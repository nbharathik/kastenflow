// What was found as rows of one list: a page, then the sentences found in it,
// then how many more it has. Every row is as high as the others, so a long
// list draws only what is in view. Pure.

import type { Found, Passage, Span } from "../../lib/vault/search-types";

/** Sentences shown under a page until it is unfolded. */
export const SHOWN = 3;
/** Sentences asked for in one page. */
export const PASSAGES = 50;

export type Hit =
  | { kind: "page"; id: string; found: Found }
  /** `passage` is a sentence found; before the page's sentences are read, the one the search brought. */
  | { kind: "text"; id: string; found: Found; passage: Passage }
  /** `more` sentences are folded away, or 0 when all are shown and can be folded. */
  | { kind: "more"; id: string; found: Found; more: number; most: boolean };

export interface HitRows {
  /** The rows of the notes that hold every word, and of those that hold most. */
  main: string[];
  near: string[];
  of: ReadonlyMap<string, Hit>;
}

/** The sentence that came with the page itself. */
const snippetOf = (found: Found): Passage[] => (found.snippet.trim() ? [{ line: -1, text: found.snippet, marks: found.snippetMarks, heading: found.heading }] : []);

export function rowsOf(hits: readonly Found[], passagesOf: (found: Found) => readonly Passage[] | null, open: ReadonlySet<string>): HitRows {
  const rows: HitRows & { of: Map<string, Hit> } = { main: [], near: [], of: new Map() };
  const seen = new Set<string>();
  for (const found of hits) {
    if (seen.has(found.path)) continue;
    seen.add(found.path);
    const list = found.near ? rows.near : rows.main;
    const add = (hit: Hit) => {
      list.push(hit.id);
      rows.of.set(hit.id, hit);
    };
    add({ kind: "page", id: found.path, found });
    const read = passagesOf(found);
    const all = read?.length ? read : snippetOf(found);
    const unfolded = open.has(found.path);
    // One more is shown rather than named.
    const fits = all.length <= SHOWN + 1;
    all.slice(0, unfolded || fits ? all.length : SHOWN).forEach((passage, i) => add({ kind: "text", id: `${found.path}#${i}`, found, passage }));
    if (!fits) add({ kind: "more", id: `${found.path}#more`, found, more: unfolded ? 0 : all.length - SHOWN, most: all.length >= PASSAGES });
  }
  return rows;
}

/** The next hit from the row `from`, going round at the ends: every sentence, and a page that has none. */
export function hitFrom({ main, near, of }: HitRows, from: string | null, by: 1 | -1): string | null {
  const order = [...main, ...near];
  const isHit = (at: number): boolean => {
    const hit = of.get(order[at]!);
    return hit?.kind === "text" || (hit?.kind === "page" && of.get(order[at + 1] ?? "")?.kind !== "text");
  };
  const start = from === null ? -1 : order.indexOf(from);
  // From nowhere, back leads to the last one.
  let at = start < 0 && by < 0 ? order.length : start;
  for (let i = 0; i < order.length; i++) {
    at = (at + by + order.length) % order.length;
    if (isHit(at)) return order[at]!;
  }
  return null;
}

/** The words lit in a passage, as they are written there, the longest first. */
export const litWords = ({ text, marks }: Pick<Passage, "text" | "marks">): string[] =>
  [...new Set(marks.map(([from, to]) => text.slice(from, to).trim()))].filter(Boolean).sort((a, b) => b.length - a.length);

/** Letters kept before the first word lit, so that it is in sight in a narrow row. */
const LEAD = 36;

/** The text from a little before its first mark, cut between two words. */
export function trimmed(text: string, marks: readonly Span[]): { text: string; marks: Span[] } {
  const first = marks[0]?.[0] ?? 0;
  if (first <= LEAD) return { text, marks: [...marks] };
  const space = text.indexOf(" ", first - LEAD);
  const from = space >= 0 && space < first ? space + 1 : first - LEAD;
  return { text: `…${text.slice(from)}`, marks: marks.map(([a, b]): Span => [a - from + 1, b - from + 1]) };
}

export interface LitPart {
  text: string;
  lit: boolean;
}

/** `text` cut at its marks, for drawing. Marks that overlap or lie outside are taken as far as they go. */
export function litParts(text: string, marks: readonly Span[]): LitPart[] {
  const parts: LitPart[] = [];
  let at = 0;
  for (const [a, b] of [...marks].sort((x, y) => x[0] - y[0])) {
    const [from, to] = [Math.max(a, at), Math.min(b, text.length)];
    if (to <= from) continue;
    if (from > at) parts.push({ text: text.slice(at, from), lit: false });
    parts.push({ text: text.slice(from, to), lit: true });
    at = to;
  }
  if (at < text.length) parts.push({ text: text.slice(at), lit: false });
  return parts;
}
