// The preview's search box: the notes that hold all words, then those that
// hold most, and the matching lines of one note. The core does more (words
// inside words of any script, misspelt words); this one is enough to use the
// app in a browser.

import type { FindRequest, Found, FoundNotes, OldText, OldTextState, Passage, SearchOps, Span } from "../../../lib/vault/search-types";
import { dayOf } from "../../../lib/dates";
import { inSpan } from "../../../lib/day-words";
import type { Hit, NoteMeta } from "../../../lib/vault/types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { spanOfValue } from "../../library/date-filter";
import { MemoryMarks } from "./memory-marks";
import { oldSamples } from "./old-samples";

/** Text to compare: lower case, without accents, each letter still where it was. */
export const fold = (text: string): string => text.replace(/[\u0080-\uffff]/g, (c) => c.normalize("NFD")[0]!).toLowerCase();

interface Asked {
  words: string[];
  /** Whether a note passes the filters. */
  fits(note: NoteMeta): boolean;
  /** Whether it asks for more than words. */
  filtered: boolean;
}

/** Takes the filters the preview knows out of a query. */
export function readQuery(query: string): Asked {
  const tests: ((note: NoteMeta) => boolean)[] = [];
  const words: string[] = [];
  for (const [, key, quoted, plain, word] of query.matchAll(/(\w+:|#)(?:"([^"]*)"|(\S*))|(\S+)/g)) {
    const value = fold(quoted ?? plain ?? "");
    const kind = key?.replace(":", "").toLowerCase();
    if (word !== undefined) words.push(fold(word.replace(/"/g, "")));
    else if (!value) continue;
    else if (kind === "#" || kind === "tag") tests.push((n) => n.tags.some((t) => fold(t) === value));
    else if (kind === "project") tests.push((n) => fold(n.project ?? "") === value);
    else if (kind === "type") tests.push((n) => n.kind === value);
    else if (kind === "after") tests.push((n) => new Date(n.modified).toISOString().slice(0, 10) >= value);
    else if (kind === "before") tests.push((n) => new Date(n.modified).toISOString().slice(0, 10) < value);
    else if (kind === "updated" || kind === "created" || kind === "on") {
      const span = spanOfValue(value);
      const within = (day: string | null) => day !== null && span !== null && inSpan(day, span);
      if (!span) words.push(value);
      else tests.push((n) => (kind !== "created" && within(dayOf(n.updated) ?? dayOf(n.modified))) || (kind !== "updated" && within(dayOf(n.created))));
    } else words.push(value);
  }
  return { words: words.filter(Boolean), fits: (note) => tests.every((test) => test(note)), filtered: tests.length > 0 };
}

/** Every place one of `words` stands in `text`, in order, without overlaps. */
export function marksOf(text: string, words: readonly string[]): Span[] {
  const at = fold(text);
  const all: Span[] = [];
  for (const word of words) for (let i = at.indexOf(word); word && i >= 0; i = at.indexOf(word, i + word.length)) all.push([i, i + word.length]);
  all.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  return all.filter((span, i) => i === 0 || span[0] >= Math.max(...all.slice(0, i).map((s) => s[1])));
}

/** The lines of `body` that hold a word, those with the most words first. */
function passagesOf(body: string, words: readonly string[]): (Passage & { held: number })[] {
  const out: (Passage & { held: number })[] = [];
  let heading: string | null = null;
  body.split("\n").forEach((raw, line) => {
    const title = /^#{1,6}\s+(.*)$/.exec(raw);
    if (title) heading = title[1]!.trim();
    const plain = raw.replace(/^\s*(?:#{1,6}|[-*+]|\d+\.|>)\s+/, "").trim();
    const held = words.filter((w) => fold(plain).includes(w)).length;
    if (held === 0) return;
    const first = marksOf(plain, words)[0]![0];
    const from = plain.length > 160 ? Math.max(0, first - 60) : 0;
    const text = `${from > 0 ? "…" : ""}${plain.slice(from, from + 160)}${from + 160 < plain.length ? "…" : ""}`;
    out.push({ line, text, marks: marksOf(text, words), heading, held });
  });
  return out;
}

export class MemorySearch extends MemoryMarks implements SearchOps {
  private oldText = true;

  private bodyOf(path: string): string {
    return splitFrontmatter(this.data.files[path]?.text ?? "").body;
  }

  /** The search collections run: filters narrow what the words find, and alone they find every note that fits. */
  override async search(query: string, limit = 20): Promise<Hit[]> {
    const { words, fits, filtered } = readQuery(query);
    if (!filtered) return super.search(query, limit);
    const notes = new Map((await this.list()).filter((note) => note.kind !== "template" && fits(note)).map((note) => [note.path, note]));
    if (words.length > 0) return (await super.search(words.join(" "), Infinity)).filter((hit) => notes.has(hit.path)).slice(0, limit);
    return [...notes.values()]
      .sort((a, b) => a.title.localeCompare(b.title))
      .slice(0, limit)
      .map(({ path, title, icon }) => ({ path, title, icon, snippet: "", score: 0 }));
  }

  async findNotes({ query, limit = 20, recent = [] }: FindRequest): Promise<FoundNotes> {
    const { words, fits } = readQuery(query);
    if (!query.trim()) return { hits: [], meant: null, more: false };
    const whole = words.join(" ");
    const found: (Found & { score: number })[] = [];
    for (const note of await this.list()) {
      if (note.kind === "template" || !fits(note)) continue;
      const title = fold(note.title);
      const body = this.bodyOf(note.path);
      const text = fold(body);
      const held = words.filter((w) => title.includes(w) || text.includes(w)).length;
      if (words.length > 0 && (held === 0 || held < words.length - Math.floor(words.length / 3))) continue;
      const near = held < words.length;
      const best = passagesOf(body, words).sort((a, b) => b.held - a.held || a.line - b.line)[0];
      const inTitle = words.filter((w) => title.includes(w)).length;
      const at = recent.indexOf(note.path);
      const score = (near ? 0 : 1000) + (title === whole ? 500 : title.startsWith(whole) ? 300 : 0) + inTitle * 100 + (best && fold(best.heading ?? "").includes(whole) ? 30 : 0) + (at >= 0 ? 20 - Math.min(at, 19) : 0);
      found.push({ path: note.path, title: note.title, icon: note.icon, kind: note.kind, project: note.project, snippet: best?.text ?? "", titleMarks: marksOf(note.title, words), snippetMarks: best?.marks ?? [], heading: best?.heading ?? null, near, score });
    }
    found.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
    return { hits: found.slice(0, limit).map(({ score: _, ...hit }) => hit), meant: null, more: found.length > limit };
  }

  async findPassages(path: string, query: string, limit = 20): Promise<Passage[]> {
    return passagesOf(this.bodyOf(path), readQuery(query).words)
      .slice(0, limit)
      .map(({ held: _, ...passage }) => passage);
  }

  /** Samples of removed text: the preview does not read its history for more. */
  async searchOldText(query: string, limit = 20): Promise<OldText[]> {
    const { words } = readQuery(query);
    if (!this.oldText || words.length === 0) return [];
    const notes = new Map((await this.list()).map((note) => [note.path, note]));
    return oldSamples
      .filter(({ path, text }) => words.every((w) => fold(text).includes(w)) && !this.bodyOf(path).includes(text))
      .slice(0, limit)
      .map((old) => ({ ...old, title: notes.get(old.path)?.title ?? old.title, gone: !notes.has(old.path), marks: marksOf(old.text, words) }));
  }

  async oldTextState(): Promise<OldTextState> {
    return { on: this.oldText, ready: true, read: 0, total: 0 };
  }

  async setOldText(on: boolean): Promise<OldTextState> {
    this.oldText = on;
    return this.oldTextState();
  }
}
