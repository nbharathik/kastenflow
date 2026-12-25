// Autosave for one open page. Edits to the body and the header wait until
// typing pauses, then go to the vault one at a time, each with the hash of
// the version it replaces, so a change made on disk meanwhile is never
// overwritten.

import { localStamp } from "../../templates/template-vars";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { readKeys } from "../../pages/page/page-meta";
import type { NoteFile, Renamed, VaultClient } from "../../../lib/vault/types";
import { mark } from "../../../lib/trace";
import { mergeWords } from "./merge-words";
import { passTyping } from "./open-page";

export type HeaderKey = "icon" | "cover" | "font" | "width" | "text" | "locked" | "opens" | "layout" | "slides-theme" | "language";
export type SaveState = "saved" | "edited" | "saving" | "failed";

export interface SessionEvents {
  onState(state: SaveState): void;
  /** The note as the vault now has it, after each write. */
  onNote(note: NoteFile): void;
  /** The note has a new title, and perhaps a new path. */
  onRenamed(from: string, renamed: Renamed): void;
  /** The file changed on disk; the editor's version went to `copy`. The
   * session has ended, unless the page goes on with it (`goOn`). */
  onConflict(copy: string, note: NoteFile): void;
  /** The file changed on disk on other lines and both edits are now in
   * `note`. The editor should show it, or `pending` when newer typing is
   * waiting (merged into it too), and write that next. The session has
   * ended, unless the page goes on with it (`goOn`). */
  onMerged(note: NoteFile, pending: string | null): void;
  onError(message: string): void;
  /** The note's file was gone (moved or deleted outside Kasten) while
   * typing waited: the typing was kept as `note` instead. */
  onRecovered?(note: NoteFile, title: string): void;
  /** Typing waits to be written, typed on the version `base`; or, with
   * null, none waits any more. */
  onUnsaved?(body: string | null, base: string): void;
  /** Typed after this session ended, on the text `before`: the page was
   * started again, and its old editor was on screen a moment longer. */
  onLate?(before: string, typed: string): void;
  /** The file may differ from what the editor shows (a change on disk was
   * seen while saving, or a write brought one in) and nothing waits any
   * more: look at the file again. */
  onRecheck?(): void;
  /** The file has another version than the page knew of. The page takes it into its open editor (`goOn`) and answers true, or false
   * when it has to be done another way. `base` is what the page's text was last the same as. */
  onArrived?(note: NoteFile, base: string): boolean;
}

/** What waits outside the editor: the file's own version of the block being written in. */
export interface Waiting {
  /** Called with what the editor showed and what it shows after the next key; answers the text to go on with. */
  meet(before: string, typed: string): string;
}

/** What a page still had to write when it was closed. */
export interface LeftOver {
  body: string | null;
  /** The hash of the version it was typed on. */
  base: string;
  title: string | null;
  header: ReadonlyMap<HeaderKey, string | null>;
}

/** Whether a call failed because the file is not there, as both vaults
 * say it, rather than for any other reason. */
export const missing = (err: unknown) => /^No (?:note|board) at /.test(err instanceof Error ? err.message : String(err));

/** The frontmatter keys a page is drawn from. What else the frontmatter says (a property, a tag) is shown from the lists. */
const DRAWN = ["title", "icon", "cover", "font", "width", "text", "locked", "opens", "layout", "slides-theme", "language"] as const;

/** What the page draws of its frontmatter, to tell two of them apart by. */
function drawn(front: string): string {
  const { values } = readKeys(front);
  return JSON.stringify(DRAWN.map((key) => values[key] ?? null));
}

/** How long to wait before trying a failed save again, one per failure in a row. */
export const RETRY_MS: readonly number[] = [2_000, 5_000, 15_000, 30_000];

/** How long after the last key a page is written. A save itself takes about 20 ms, so this wait is what the reader feels. */
export const SAVE_DELAY_MS = 300;

export class PageSession {
  private hash: string;
  private savedBody: string;
  /** The frontmatter as the page last saw it. */
  private front: string;
  private body: string | null = null;
  /** The body being written right now: until it settles, the disk is about to differ from `savedBody`. */
  private inflight: string | null = null;
  /** Set when the file may have changed outside while edits were being written. */
  private recheck = false;
  private readonly header = new Map<HeaderKey, string | null>();
  private title: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** The next try after a save failed, and how many failed in a row. */
  private retry: ReturnType<typeof setTimeout> | null = null;
  private failures = 0;
  private chain: Promise<void> = Promise.resolve();
  private running = false;
  private stopped = false;
  /** The words typed that the editor could not turn into Markdown, while they are not in the file. */
  private lost: string | null = null;
  /** Set while the editor takes in a large paste: what it handed over last is not all it has. */
  private expecting = false;
  /** What waits was typed on an earlier version than `savedBody`. That version is only in the vault, so only the vault can join the two. */
  private earlier = false;
  /** The text the editor last had, saved or not. */
  private shown: string;
  /** A change in the file that the editor does not show yet. */
  private aside: Waiting | null = null;

  constructor(
    private readonly client: VaultClient,
    private notePath: string,
    loaded: NoteFile,
    private readonly events: SessionEvents,
    private readonly delay = SAVE_DELAY_MS,
  ) {
    const { prefix, body } = splitFrontmatter(loaded.text);
    this.hash = loaded.hash;
    this.front = prefix;
    this.savedBody = body;
    this.shown = body;
    this.name = loaded.meta.title;
    this.noteId = loaded.meta.id;
  }

  /** The note's title, for a page that keeps typing its file lost. */
  private name: string;
  private noteId: string | null;

  /** The note's id as the vault last said it: a page given an id while it is open has it from then on. */
  get id(): string | null {
    return this.noteId;
  }

  /** What is kept of the typing in case the app ends now: the words that cannot be written, else what waits to be. */
  get keeps(): string | null {
    return this.lost ?? this.body;
  }

  /** The title that was typed and is not saved, if any. */
  get typedTitle(): string | null {
    return this.title;
  }

  /** The page's words when the editor could not turn them into Markdown: they are all there is of what was typed. */
  get lostWords(): string | null {
    return this.lost;
  }

  /** Those words are kept elsewhere now, so this page has nothing left to save. */
  giveUpWords(): void {
    this.lost = null;
  }

  /** Where the note is now; a rename can move it. */
  get path(): string {
    return this.notePath;
  }

  private get waiting(): boolean {
    return this.body !== null || this.header.size > 0 || this.title !== null;
  }

  /** Whether edits are waiting or being written. */
  get busy(): boolean {
    return this.running || this.waiting;
  }

  /** Whether a write is on its way: what the file says is not known until it is answered. */
  get writing(): boolean {
    return this.running;
  }

  /** Whether it takes edits: it has not ended. */
  get live(): boolean {
    return !this.stopped;
  }

  /** Whether something typed is not in the file: it waits, is being written, or could not be turned into Markdown. */
  get unsaved(): boolean {
    return this.busy || this.lost !== null;
  }

  /** Whether the last save failed (another try is on its way) or cannot be made at all, so asking again at once is no use. */
  get failing(): boolean {
    return this.retry !== null || this.lost !== null;
  }

  /** What a person calls the page: the title they typed, or else the one the vault last said. */
  get called(): string {
    return this.title?.trim() || this.name;
  }

  /** What would be gone if the app ended now: what is being written counts until the vault has it. */
  get atRisk(): string | null {
    return this.keeps ?? this.inflight;
  }

  /** The text of the file as this page last read or wrote it. */
  get savedText(): string {
    return this.savedBody;
  }

  get currentHash(): string {
    return this.hash;
  }

  /** Takes in a change made to the note outside the editor, such as its
   * properties or tags from the side panel, so the next save builds on it.
   * Returns false when the page would show something else (its text, its
   * title or its icon) or edits are waiting: then the page should reload
   * instead. */
  adopt(note: NoteFile): boolean {
    if (note.meta.path !== this.notePath || this.busy) return false;
    const { prefix, body } = splitFrontmatter(note.text);
    if (body !== this.savedBody || drawn(prefix) !== drawn(this.front)) return false;
    this.hash = note.hash;
    this.front = prefix;
    this.events.onNote(note);
    return true;
  }

  /** The text the editor shows, as it was last handed over. */
  get text(): string {
    return this.shown;
  }

  /** Whether typing waits that is not in the file. */
  get typing(): boolean {
    return this.body !== null;
  }

  /** The editor shows all the file has: nothing waits outside it any more. */
  caughtUp(shown: string): void {
    this.aside = null;
    this.shown = shown;
  }

  /** Whether the page would show the same if it were started again on `note`: only what the panel and the lists show can differ. */
  shows(note: NoteFile): boolean {
    const { prefix, body } = splitFrontmatter(note.text);
    return body === this.savedBody && drawn(prefix) === drawn(this.front);
  }

  /** The app moved or renamed the page's file from elsewhere (a drag in the sidebar): what is typed next goes to where it is now. */
  moved(to: string): void {
    this.notePath = to;
    // What is kept of the typing goes along.
    if (this.keeps !== null) this.events.onUnsaved?.(this.keeps, this.hash);
  }

  /** What is typed next was typed on `base`, an earlier version than the note this page was started on: typing that a crash kept, or
   * that an earlier page of this file could not save. Until the vault has joined it, it never goes on the file as it is now. */
  typedOn(base: string): void {
    this.earlier = base !== this.hash;
    this.hash = base;
  }

  /** Gives up the typing that waits to the page as it starts again on `note`, joined with what the file says there: null when nothing
   * waits, or when both changed the same lines. Those words stay here then, and this session's own save keeps them in a copy. */
  handOver(note: NoteFile): string | null {
    if (this.body === null) return null;
    const joined = this.with(note);
    if (joined !== null) this.body = null;
    return joined;
  }

  /** Ends a page that was closed before its file took everything: the page that was opened again goes on with what is left, on the
   * version it was typed on. Null when nothing waits, or while it is being written. */
  giveOver(): LeftOver | null {
    if (this.running || !this.waiting) return null;
    const left = { body: this.body, base: this.hash, title: this.title, header: new Map(this.header) };
    this.body = null;
    this.title = null;
    this.header.clear();
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.retry) clearTimeout(this.retry);
    this.timer = this.retry = null;
    return left;
  }

  /** What the page would say with `note`, its file as it is now, taken in: the typing that waits joined with it, null when both
   * changed the same words. */
  with(note: NoteFile): string | null {
    const theirs = splitFrontmatter(note.text).body;
    if (this.body === null) return theirs;
    if (this.earlier) return null;
    return mergeWords(this.savedBody, this.body, theirs) ?? (this.inflight === null ? null : mergeWords(this.inflight, this.body, theirs));
  }

  /** The page goes on, on the file as `note` has it: the editor shows `body` now, and what that has more than the file is written next.
   * With `aside` it is the file that has more, and nothing is written until the person types. */
  goOn(note: NoteFile, body: string, aside: Waiting | null = null): void {
    const { prefix, body: theirs } = splitFrontmatter(note.text);
    this.hash = note.hash;
    this.earlier = false;
    this.front = prefix;
    this.savedBody = theirs;
    this.name = note.meta.title;
    if (note.meta.id) this.noteId = note.meta.id;
    this.shown = body;
    this.aside = aside;
    this.stopped = false;
    this.body = aside !== null || body === theirs ? null : body;
    if (this.body !== null) {
      this.events.onUnsaved?.(body, this.hash);
      this.schedule();
    } else if (!this.unsaved) {
      this.events.onUnsaved?.(null, this.hash);
      this.events.onState("saved");
    }
  }

  /** Typing done on the text `before`, joined with what this page shows; null when both changed the same words. */
  join(before: string, typed: string): string | null {
    return mergeWords(before, typed, this.shown);
  }

  editBody(body: string): void {
    const before = this.shown;
    if (this.aside && !this.stopped) {
      // The same text again is no typing: written, it would take back what waits.
      if (body === before) return;
      const { aside } = this;
      this.aside = null;
      body = aside.meet(before, body);
    }
    this.shown = body;
    if (this.stopped) {
      if (body !== before) this.events.onLate?.(before, body);
      return;
    }
    // The editor handed over a page it can write again: what it could not write before is not what it shows now.
    const lost = this.lost;
    this.lost = null;
    // Nothing to write only when the editor already matches what is on disk,
    // or what is about to be there.
    if (this.body === null && body === (this.inflight ?? this.savedBody)) {
      if (lost !== null) {
        this.events.onUnsaved?.(null, this.hash);
        this.events.onState("saved");
      }
      return;
    }
    this.body = body;
    this.events.onUnsaved?.(body, this.hash);
    this.schedule();
  }

  /** The editor could not turn the page into Markdown (so there is nothing to write): the page says it is not saved, and `words`, what
   * is typed in it as plain text, is kept on this computer. It stays so until the editor hands over a page that can be written. */
  failEdit(words: string, message: string): void {
    if (this.stopped) return;
    this.lost = words;
    this.events.onUnsaved?.(words, this.hash);
    this.events.onState("failed");
    this.events.onError(message);
  }

  /** A large paste is on its way into the editor, or has ended. Until then the page never says it is saved: the editor hands over what it
   * has now and then, and what is typed since is not in the file yet. */
  expect(more: boolean): void {
    if (this.expecting === more) return;
    this.expecting = more;
    if (this.stopped || this.unsaved) return;
    this.events.onState(more ? "edited" : "saved");
  }

  /** Whether a change to this header field still waits to be written: a write that failed keeps it for the next try. */
  holds(key: HeaderKey): boolean {
    return this.header.has(key);
  }

  editHeader(key: HeaderKey, value: string | null): void {
    if (this.stopped) return;
    this.header.set(key, value);
    this.schedule();
  }

  /** Renames the note, updating links to it. Written with the next flush;
   * the title field flushes when it loses focus. */
  rename(title: string): void {
    if (this.stopped) return;
    this.title = title;
    this.schedule();
  }

  /** A change on disk was seen while edits were waiting or being written:
   * look at the file again when they are done. */
  recheckWhenIdle(): void {
    this.recheck = true;
  }

  /** Writes everything waiting now. */
  flush(): Promise<void> {
    if (this.waiting) mark("save:asked", this.notePath);
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.chain = this.chain.then(async () => {
      if (this.earlier && this.body !== null) {
        // A title or a header is written on the file as it is now, so the text has to be joined with that first.
        await this.write(true);
        if (this.earlier) return;
      }
      await this.write();
    });
    return this.chain;
  }

  /** Stops taking edits, after writing what is waiting. */
  close(): Promise<void> {
    const done = this.flush();
    this.stopped = true;
    return done;
  }

  /** Tries a failed save again after a while, waiting longer each time,
   * even once the page has closed: it is the last chance for its text. */
  private tryAgainLater(): void {
    if (this.retry) clearTimeout(this.retry);
    const wait = RETRY_MS[Math.min(this.failures, RETRY_MS.length - 1)]!;
    this.failures++;
    this.retry = setTimeout(() => {
      this.retry = null;
      void this.flush();
    }, wait);
  }

  private schedule(): void {
    this.events.onState("edited");
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), this.delay);
  }

  private async write(textOnly = false): Promise<void> {
    if (!this.waiting) return;
    this.running = true;
    this.events.onState("saving");
    // What this write takes on; whatever does not reach the vault goes back.
    let title: string | null = null;
    const header = new Map<HeaderKey, string | null>();
    let body: string | null = null;
    try {
      if (this.title !== null && !textOnly) {
        title = this.title;
        this.title = null;
        const from = this.notePath;
        // Against the page as this one last read it: a change made outside since is not renamed over.
        const renamed = await this.client.rename(from, title, this.hash);
        title = null;
        this.notePath = renamed.note.meta.path;
        this.take(renamed.note);
        this.name = renamed.note.meta.title;
        this.events.onRenamed(from, renamed);
      }
      for (const [key, value] of textOnly ? [] : [...this.header]) {
        this.header.delete(key);
        header.set(key, value);
        const note = await this.client.setMeta(this.notePath, key, value, this.hash);
        header.delete(key);
        this.take(note);
        this.follow(note);
        this.events.onNote(note);
      }
      if (this.body !== null && this.events.onArrived) await this.lookFirst();
      if (this.body !== null) {
        body = this.body;
        this.body = null;
        this.inflight = body;
        const saved = await this.client.saveBody(this.notePath, body, this.hash);
        mark("save:written", this.notePath);
        const written = body;
        body = null;
        const { prefix, body: merged } = splitFrontmatter(saved.note.text);
        // Joined with nothing the page shows (a property, a tag), it goes on as it is: only what it did not type is worth a new start.
        if (saved.status === "merged" && (merged !== written || drawn(prefix) !== drawn(this.front))) {
          this.events.onNote(saved.note);
          // The last moments of typing are in the editor alone: they are part of what is typed meanwhile.
          passTyping(this);
          // An open editor takes in what came, and the page goes on.
          if (!this.stopped && merged !== written && this.events.onArrived?.(saved.note, written)) {
            this.failures = 0;
            return this.events.onState(this.waiting ? "edited" : "saved");
          }
          // Typing done meanwhile is based on the editor's text: bring the
          // other side's lines into it too. If they overlap, keep the old
          // base so the next save merges in the core or keeps a copy.
          const pending = this.body === null ? null : mergeWords(written, this.body, merged);
          if (this.body !== null && pending === null) return this.events.onState("edited");
          this.hash = saved.note.hash;
          this.earlier = false;
          this.front = prefix;
          this.savedBody = merged;
          this.body = null;
          this.stopped = true;
          this.events.onUnsaved?.(null, this.hash);
          this.events.onMerged(saved.note, pending);
          return this.wroteUnlessOver();
        }
        if (saved.status === "conflict") {
          // Typing done during the save builds on the version that was just
          // copied, so the copy takes it in: one copy holds everything typed,
          // and nothing is left to write over the change made outside (a
          // second write on the old base would only make a second copy, and
          // leave typing kept for a "crash" that never happened).
          await this.keepInCopy(saved.copy);
          // If it could not be put in the copy, it keeps the old base, so its
          // write merges or makes a copy in turn and never overwrites the
          // change made outside.
          if (this.body === null) {
            this.hash = saved.note.hash;
            this.earlier = false;
            this.events.onUnsaved?.(null, this.hash);
          }
          this.stopped = true;
          this.events.onConflict(saved.copy, saved.note);
          return this.wroteUnlessOver();
        }
        this.hash = saved.note.hash;
        this.earlier = false;
        this.follow(saved.note);
        // As written: the vault may spell a rule on top of the page its own way.
        this.front = prefix;
        this.savedBody = merged;
        this.events.onNote(saved.note);
      }
      this.wrote();
    } catch (err) {
      // Nothing typed is dropped: it is written with the next try, unless
      // newer edits have taken its place.
      if (title !== null && this.title === null) this.title = title;
      for (const [key, value] of header) if (!this.header.has(key)) this.header.set(key, value);
      if (body !== null && this.body === null) this.body = body;
      if (await this.recovered()) return;
      // A title that was not taken is kept beside the text, should the app end before the next try.
      if (this.title !== null) this.events.onUnsaved?.(this.keeps ?? this.shown, this.hash);
      // First, so that whoever hears of it can tell that another try is on its way (`failing`).
      this.tryAgainLater();
      this.events.onState("failed");
      this.events.onError(err instanceof Error ? err.message : String(err));
    } finally {
      this.inflight = null;
      this.running = false;
      if (this.recheck && !this.waiting && !this.stopped) {
        this.recheck = false;
        this.events.onRecheck?.();
      }
    }
  }

  /** Before typing is written over a file that changed: the page takes the change in, so that the two are joined block by block, and
   * no copy of the page is needed. A file that cannot be read is the write's to deal with. */
  private async lookFirst(): Promise<void> {
    if (this.stopped) return;
    const now = await this.client.read(this.notePath).catch(() => null);
    if (!now || now.hash === this.hash || this.stopped) return;
    passTyping(this);
    if (splitFrontmatter(now.text).body !== this.savedBody) this.events.onArrived?.(now, this.savedBody);
  }

  /** A write reached the vault: says what is still left to write, if anything. */
  private wrote(): void {
    this.failures = 0;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    if (!this.waiting && this.lost === null) this.events.onUnsaved?.(null, this.hash);
    // Typed meanwhile: it builds on what was just written, and a new page has its path now.
    else if (this.keeps !== null) this.events.onUnsaved?.(this.keeps, this.hash);
    // Never "Saved" while words the editor could not write are still only in the crash copy.
    this.events.onState(this.waiting || (this.expecting && this.lost === null) ? "edited" : this.lost !== null ? "failed" : "saved");
  }

  /** The same after a change from outside came with the write: only when the page went on with this session. */
  private wroteUnlessOver(): void {
    if (!this.stopped) this.wrote();
  }

  /** Puts the typing done while a conflicting save was on its way into the copy that save made, the latest of it too: the copy is
   * a note of its own, so this cannot touch the change made outside. What is not written stays waiting. */
  private async keepInCopy(copy: string): Promise<void> {
    // The last moments of typing are in the editor alone, and typing can go on while the copy is written: look again until none is
    // left, a few times at most.
    for (let again = 0; again < 5; again++) {
      passTyping(this);
      const typed = this.body;
      if (typed === null) return;
      try {
        const note = await this.client.read(copy);
        const done = await this.client.saveBody(note.meta.path, typed, note.hash);
        if (done.status !== "written" && done.status !== "unchanged") return;
      } catch {
        return;
      }
      if (this.body === typed) this.body = null;
    }
  }

  /** Takes the hash of a note a header or rename write answered with, only
   * when its body is the one this page last saw. Otherwise the file changed
   * outside meanwhile: keep the old base so the next body save merges (or
   * keeps a copy) instead of overwriting it, and have the page look again. */
  private take(note: NoteFile): void {
    if (note.meta.id) this.noteId = note.meta.id;
    const { prefix, body } = splitFrontmatter(note.text);
    if (body !== this.savedBody) {
      this.recheck = true;
      return;
    }
    this.hash = note.hash;
    this.front = prefix;
  }

  /** Goes on at the note's path when a write answered from another one: a
   * new page's draft (workspace/drafts.ts) became its page. */
  private follow(note: NoteFile): void {
    if (note.meta.id) this.noteId = note.meta.id;
    if (note.meta.path !== this.notePath) this.notePath = note.meta.path;
  }

  /** When the note's file is gone (moved or deleted outside Kasten), keeps
   * the waiting typing as a new page instead of trying the old one
   * forever. False when the file is there, or nothing could be kept. */
  private async recovered(): Promise<boolean> {
    // Only a note that is not there: a read that fails for another reason
    // (a locked or unreachable vault) keeps trying, and keeps the typing.
    const gone = await this.client.read(this.notePath).then(
      () => false,
      (err: unknown) => missing(err),
    );
    if (!gone) return false;
    const body = this.body;
    if (body === null) {
      // Only a header or title change waited: there is no text to keep and
      // nowhere to put the change, so say so instead of showing "Saved".
      this.header.clear();
      this.title = null;
      this.stopped = true;
      this.failures = 0;
      if (this.retry) clearTimeout(this.retry);
      this.retry = null;
      this.events.onUnsaved?.(null, this.hash);
      this.events.onState("failed");
      this.events.onError("This page was moved or deleted outside KastenFlow, so that change was not saved");
      return true;
    }
    let saved: { note: NoteFile };
    try {
      const title = `${this.name} (recovered)`;
      const made = await this.client.create({ kind: "page", title, date: localStamp() });
      saved = await this.client.saveBody(made.meta.path, body, made.hash);
    } catch {
      return false;
    }
    // Told while the session is still at the old path, so the page can move its tab and drop what it kept under it.
    this.events.onRecovered?.(saved.note, this.name);
    // The session goes on at the recovered page: what is typed from here on is written there, never dropped.
    this.notePath = saved.note.meta.path;
    this.hash = saved.note.hash;
    this.earlier = false;
    this.savedBody = splitFrontmatter(saved.note.text).body;
    this.name = saved.note.meta.title;
    if (saved.note.meta.id) this.noteId = saved.note.meta.id;
    // A header or title change had nowhere to go (the note it belonged to is not there), but typing done meanwhile has.
    this.header.clear();
    this.title = null;
    if (this.body === body) this.body = null;
    this.failures = 0;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    if (this.body === null) {
      this.events.onUnsaved?.(null, this.hash);
      this.events.onState("saved");
    } else {
      this.events.onUnsaved?.(this.body, this.hash);
      this.schedule();
    }
    return true;
  }
}
