// The notes on this device: their texts, what is known of each, and the
// search index. It runs in a worker, so that reading ten thousand notes never
// holds up a finger on the screen, and it never touches the network.

import { readBib, type Work } from "../core/bib";
import { Directory } from "../core/directory";
import { byFit, filesIn, namedBy, type FileInfo } from "../core/files";
import { splitNote } from "../core/frontmatter";
import { changedAt, readNote, type NoteInfo } from "../core/note";
import { isNote, isVisible } from "../core/paths";
import { captioned, readable } from "../core/readable";
import { sectionOf } from "../core/section";
import { Vault } from "../core/vault";
import type { Entry } from "../github/client";
import { readPage, type Page } from "../render/index";
import { SearchIndex, type Saved } from "../search/index";
import { hasFilters, matches, parseQuery, snippet, titleBonus, type Piece } from "../search/query";
import type { Change, Store } from "../store/store";

/** Raised when notes are read in a new way, or other files are asked for: what is known of each is then read again from its text, and the whole list of files is asked for once more. */
const READING = 3;
/** The person's own maths commands, which the pages' formulas are drawn with. */
const MATHS = "templates/macros.tex";
/** The files taken from the branch. The maths commands lie among the templates, which are left out. */
const isTaken = (path: string): boolean => isVisible(path) || path === MATHS;
/** GitHub may answer with the branch as it was a moment ago; what was just sent stays shown this long. */
const JUST_SENT = 120_000;
/** Work that may take long is done in turns of this many milliseconds, so that a note opens in between. */
const TURN = 20;
/** Notes that have been read are kept on the device at least this often, in milliseconds. */
const KEEP_AFTER = 250;

interface Kept {
  path: string;
  sha: string;
  text: string;
}

interface TreeState {
  etag: string;
  entries: Entry[];
  sent: { entry: Entry; at: number }[];
}

export interface Opened {
  notes: NoteInfo[];
  /** Everything visible that is no note. */
  files: Entry[];
  etag: string;
  /** What still has to be fetched, the most wanted first. */
  wanted: Entry[];
}

export interface Drawn {
  info: NoteInfo;
  page: Page;
  backlinks: { path: string; title: string; icon: string; context: string }[];
  /** The code of its language when its author says one, else "". */
  language: string;
  /** The person's own maths commands, for a page with formulas. */
  maths: string;
}

export interface Row {
  path: string;
  title: string;
  icon: string;
  kind: string;
  place: string;
  archived: boolean;
  pieces: Piece[];
}

export interface Results {
  rows: Row[];
  /** Notes found beyond `rows`. */
  more: number;
  /** Files with such a name. */
  files: FileInfo[];
  /** Not while the index is still being opened: there may be more than was found. */
  ready: boolean;
}

export class Library {
  private notes = new Map<string, NoteInfo>();
  private tree: TreeState = { etag: "", entries: [], sent: [] };
  private index = new SearchIndex();
  private directory: Directory | null = null;
  private vault: Vault | null = null;
  private papers: FileInfo[] | null = null;
  private works: Map<string, Work> | null = null;
  private indexing: Promise<void> = Promise.resolve();
  private indexed = false;
  private over = false;

  constructor(
    private readonly store: Store,
    private readonly now: () => number = Date.now,
  ) {}

  /** Opens the notes. The search index follows by itself: nothing on a screen waits for it. */
  async open(): Promise<Opened> {
    const [tree, infos, version] = await Promise.all([
      this.store.get<TreeState>("state", "tree"),
      this.store.all<NoteInfo>("infos"),
      this.store.get<number>("state", "reading"),
    ]);
    if (tree) this.tree = tree;
    if (version === READING || !tree) for (const info of infos) this.notes.set(info.path, info);
    else await this.readAgain();
    this.changed();
    this.indexed = false;
    this.indexing = this.openIndex().then(
      () => void (this.indexed = true),
      (error: unknown) => {
        if (!this.over) throw error;
      },
    );
    // Whoever needs the index hears of it; until then it is nobody's fault.
    this.indexing.catch(() => undefined);
    return { notes: [...this.notes.values()], files: this.files(), etag: this.tree.etag, wanted: await this.wanted() };
  }

  /** Reads every kept text anew. */
  private async readAgain(): Promise<void> {
    const changes: Change[] = [];
    this.tree = { ...this.tree, etag: "" };
    for (const { path, sha, text } of await this.store.all<Kept>("texts")) {
      if (!isNote(path)) continue;
      const { info } = readNote(path, sha, text);
      this.notes.set(path, info);
      changes.push({ table: "infos", key: path, value: info });
    }
    await this.store.write([...changes, { table: "state", key: "reading", value: READING }]);
  }

  /** The saved index, with what it missed since it was saved. */
  private async openIndex(): Promise<void> {
    const saved = await this.store.get<{ index: Saved; shas: Record<string, string> }>("state", "index");
    this.index = SearchIndex.from(saved?.index) ?? new SearchIndex();
    const shas = saved?.shas ?? {};
    for (const path of Object.keys(shas)) if (!this.notes.has(path)) this.index.remove(path);
    const missed = [...this.notes.values()].filter((note) => shas[note.path] !== note.sha || !this.index.has(note.path));
    const all = missed.length > 200 ? new Map((await this.store.all<Kept>("texts")).map((kept) => [kept.path, kept])) : null;
    let since = performance.now();
    for (const { path } of missed) {
      const kept = all ? all.get(path) : await this.store.get<Kept>("texts", path);
      if (this.over) return;
      // A newer text of it may have come meanwhile, or the note may be gone.
      if (kept && this.notes.get(path)?.sha === kept.sha) this.indexText(kept);
      if (performance.now() - since < TURN) continue;
      await new Promise((resolve) => setTimeout(resolve));
      since = performance.now();
    }
  }

  private indexText({ path, sha, text }: Kept): void {
    const { info, body, headings } = readNote(path, sha, text);
    this.index.add({ path, title: info.title, headings, body: plainBody(body) });
    if (this.index.loose) this.index.join();
  }

  /** Takes in the branch as it is now: forgets what is gone, and says what is new. */
  async setTree(entries: Entry[], etag: string): Promise<{ files: Entry[]; wanted: Entry[]; removed: string[]; etag: string }> {
    const seen = entries.filter((entry) => isTaken(entry.path));
    const there = new Set(seen.map((entry) => entry.path));
    const sent = this.tree.sent.filter(({ entry, at }) => !there.has(entry.path) && this.now() - at < JUST_SENT);
    const all = [...seen, ...sent.map(({ entry }) => entry)];
    // While something is shown that this answer did not hold, "nothing changed since" would keep it for ever.
    this.tree = { etag: sent.length > 0 ? "" : etag, entries: all, sent };
    const paths = new Set(all.map((entry) => entry.path));
    const removed = [...this.notes.keys()].filter((path) => !paths.has(path));
    const gone = (await this.store.all<Kept>("texts")).filter((kept) => !paths.has(kept.path)).map((kept) => kept.path);
    for (const path of removed) {
      this.notes.delete(path);
      this.index.remove(path);
    }
    await this.store.write([
      { table: "state", key: "tree", value: this.tree },
      { table: "state", key: "reading", value: READING },
      ...[...new Set([...removed, ...gone])].flatMap((path) => [
        { table: "texts", key: path, value: undefined },
        { table: "infos", key: path, value: undefined },
      ]),
    ]);
    this.changed();
    return { files: this.files(), wanted: await this.wanted(), removed, etag: this.tree.etag };
  }

  /** Texts that have arrived. Gives back what is now known of the notes among them. */
  async add(items: Kept[]): Promise<NoteInfo[]> {
    const infos: NoteInfo[] = [];
    let changes: Change[] = [];
    let since = performance.now();
    // On the device first: what is shown is then there after a reload too.
    const keep = async () => {
      await this.store.write(changes);
      for (const { value } of changes.filter(({ table }) => table === "infos")) this.notes.set((value as NoteInfo).path, value as NoteInfo);
      changes = [];
      since = performance.now();
    };
    for (const item of items) {
      changes.push({ table: "texts", key: item.path, value: item });
      if (isNote(item.path)) {
        const { info } = readNote(item.path, item.sha, item.text);
        infos.push(info);
        changes.push({ table: "infos", key: item.path, value: info });
      }
      // When they take long to read, those that are read do not wait for the rest.
      if (performance.now() - since > KEEP_AFTER) await keep();
    }
    await keep();
    for (const item of items) if (isNote(item.path)) this.indexText(item);
    this.changed();
    return infos;
  }

  /** A capture GitHub has just taken, shown at once. */
  async addSent(item: Kept): Promise<NoteInfo[]> {
    const entry: Entry = { path: item.path, sha: item.sha, size: item.text.length };
    this.tree = { etag: "", entries: [...this.tree.entries.filter((e) => e.path !== item.path), entry], sent: [...this.tree.sent, { entry, at: this.now() }] };
    await this.store.write([{ table: "state", key: "tree", value: this.tree }]);
    return this.add([item]);
  }

  /** Saves the index, for the next visit to open. */
  async settle(): Promise<void> {
    await this.indexing;
    const index = this.index.save();
    const shas: Record<string, string> = {};
    for (const note of this.notes.values()) shas[note.path] = note.sha;
    await this.store.write([{ table: "state", key: "index", value: { index, shas } }]);
  }

  /** A note ready to be drawn; null when its text is not here yet. `text` is given for one that is not in the vault yet. */
  async page(path: string, text?: string): Promise<Drawn | null> {
    const kept = text === undefined ? await this.store.get<Kept>("texts", path) : { path, sha: "", text };
    if (!kept) return null;
    const { info, body, language } = readNote(path, kept.sha, kept.text);
    const page = readPage(body, await this.resolver(info, body));
    const known = this.notes.get(path);
    const directory = this.directoryNow();
    const backlinks = known
      ? this.vaultNow()
          .backlinks(known, (target, from) => {
            const found = directory.resolve(target, from);
            return found && "note" in found ? found.note : undefined;
          })
          .map(({ note, context }) => ({ path: note.path, title: note.title, icon: note.icon, context }))
      : [];
    const maths = (await this.store.get<Kept>("texts", MATHS))?.text ?? "";
    return { info, page, backlinks, maths, language };
  }

  /** A note, or one section of it, to show inside another. Null when it is not here. */
  async embed(path: string, heading: string): Promise<Page | null> {
    const kept = await this.store.get<Kept>("texts", path);
    if (!kept) return null;
    const { info, body } = readNote(path, kept.sha, kept.text);
    const part = heading ? sectionOf(body, heading) : body;
    return part === null ? null : readPage(part, await this.resolver(info, part));
  }

  async search(text: string, most: number): Promise<Results> {
    const query = parseQuery(text);
    const vault = this.vaultNow();
    const title = (project: string) => vault.projectTitle(project);
    let found: NoteInfo[];
    if (query.words.trim()) {
      found = this.index
        .search(query.words)
        .flatMap(({ path, score }) => {
          const note = this.notes.get(path);
          if (!note || !matches(query, note, title)) return [];
          // Put-aside projects are found last.
          return [{ note, score: score + titleBonus(note.title, query.words) - (vault.isArchived(note) ? 1000 : 0) }];
        })
        .sort((a, b) => b.score - a.score || changedAt(b.note) - changedAt(a.note))
        .map(({ note }) => note);
    } else if (hasFilters(query)) found = vault.shown.filter((note) => matches(query, note, title)).sort((a, b) => changedAt(b) - changedAt(a));
    else return { rows: [], more: 0, files: [], ready: true };
    const files = hasFilters(query) ? [] : (this.papers ??= filesIn(this.files().map((file) => file.path))).filter((file) => namedBy(file, query.words) && !vault.isArchivedFile(file)).sort(byFit(query.words));
    const rows = await Promise.all(
      found.slice(0, most).map(async (note): Promise<Row> => {
        const kept = await this.store.get<Kept>("texts", note.path);
        return {
          path: note.path,
          title: note.title,
          icon: note.icon,
          kind: note.kind,
          place: vault.placeOf(note),
          archived: vault.isArchived(note),
          pieces: snippet(kept ? plainBody(splitNote(kept.text).body) : note.excerpt, query.words),
        };
      }),
    );
    return { rows, more: Math.max(0, found.length - most), files, ready: this.indexed };
  }

  async destroy(): Promise<void> {
    this.over = true;
    this.notes.clear();
    this.index = new SearchIndex();
    this.tree = { etag: "", entries: [], sent: [] };
    this.changed();
    await this.store.destroy();
  }

  private async resolver(note: NoteInfo, body: string) {
    const works = body.includes("[") && body.includes("@") ? await this.bibliography() : new Map<string, Work>();
    return this.directoryNow().resolver(note, (key) => works.get(key) ?? null);
  }

  /** Every `.bib` file of the vault; the app's own comes first. */
  private async bibliography(): Promise<Map<string, Work>> {
    if (this.works) return this.works;
    const works = new Map<string, Work>();
    const paths = this.tree.entries.map((entry) => entry.path).filter((path) => /\.bib$/i.test(path));
    for (const path of paths.sort((a, b) => Number(b === "sources/references.bib") - Number(a === "sources/references.bib"))) {
      const kept = await this.store.get<Kept>("texts", path);
      if (kept) for (const [key, work] of readBib(kept.text)) if (!works.has(key)) works.set(key, work);
    }
    return (this.works = works);
  }

  private files(): Entry[] {
    return this.tree.entries.filter((entry) => !isNote(entry.path) && isVisible(entry.path));
  }

  private async wanted(): Promise<Entry[]> {
    const texts = this.tree.entries.filter((entry) => isNote(entry.path) || /\.bib$/i.test(entry.path) || entry.path === MATHS);
    const missing: Entry[] = [];
    for (const entry of texts) {
      if (isNote(entry.path)) {
        if (this.notes.get(entry.path)?.sha !== entry.sha) missing.push(entry);
      } else if ((await this.store.get<Kept>("texts", entry.path))?.sha !== entry.sha) missing.push(entry);
    }
    return missing.sort((a, b) => urgency(a) - urgency(b) || (a.path < b.path ? 1 : -1));
  }

  private changed(): void {
    this.directory = null;
    this.vault = null;
    this.papers = null;
    this.works = null;
  }

  private directoryNow(): Directory {
    return (this.directory ??= new Directory(this.notes.values(), this.files().map((file) => file.path)));
  }

  private vaultNow(): Vault {
    return (this.vault ??= new Vault([...this.notes.values()]));
  }
}

/** What a person looks for first: projects and the inbox, then the journal (its newest days come first by name), then the rest. */
function urgency({ path, size }: Entry): number {
  if (size > 500_000) return 9;
  if (path.endsWith("/_project.md") || path.startsWith("inbox/")) return 0;
  if (path.startsWith("journal/")) return 1;
  if (path.startsWith("projects/") || path.startsWith("library/")) return 2;
  return path.startsWith("chats/") ? 4 : 3;
}

/** A table's row by its cells; the row of dashes under its head says nothing. */
const cells = (row: string): string =>
  /^[\s|:-]+$/.test(row)
    ? ""
    : row
        .split(/(?<!\\)\|/)
        .map((cell) => readable(captioned(cell)))
        .filter(Boolean)
        .join(" · ");

/** A body without its marks, line by line, for the index and for the lines a search shows. */
function plainBody(body: string): string {
  return body
    .split("\n")
    .map((line) => (/^\s*\|/.test(line) ? cells(line.slice(0, 5000)) : readable(captioned(line.slice(0, 5000)))))
    .filter(Boolean)
    .join("\n");
}

