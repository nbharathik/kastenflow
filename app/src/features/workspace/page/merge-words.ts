// Joining what is typed in a page with a change made to its file meanwhile:
// line by line as the core does, and word by word where both are in one line (a
// link in it that follows a rename, while the line is being written).

import { merge3 } from "../preview/merge";

/** Texts are cut into words around the change only: what is the same at both ends is left out. */
const MOST_WORDS = 4000;
/** Stands for a line's end while words are put one to a line; it is in no page, since the vault takes it out. */
const BREAK = "\u0000";

const wordsOf = (text: string) => text.match(/\s|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? [];
const toLines = (words: readonly string[]) => words.map((word) => `${word === "\n" ? BREAK : word}\n`).join("");
const toText = (lines: string) => lines.replace(/\n/g, "").replaceAll(BREAK, "\n");

/** How much the texts have in common at their start and, past that, at their end: whole lines of it. */
function commonEnds(texts: readonly [string, string, string]): [number, number] {
  const [a, b, c] = texts;
  const least = Math.min(a.length, b.length, c.length);
  let start = 0;
  while (start < least && a[start] === b[start] && a[start] === c[start]) start++;
  start = start === 0 ? 0 : a.lastIndexOf("\n", start - 1) + 1;
  let end = 0;
  const at = (text: string) => text[text.length - 1 - end];
  while (end < least - start && at(a) === at(b) && at(a) === at(c)) end++;
  const line = a.indexOf("\n", a.length - end);
  return [start, line < 0 ? 0 : a.length - line];
}

/** The edits `ours` and `theirs` made to `base`, joined; null when they changed the same words, or words side by side. */
export function mergeWords(base: string, ours: string, theirs: string): string | null {
  const byLine = merge3(base, ours, theirs);
  if (byLine !== null) return byLine;
  const [start, end] = commonEnds([base, ours, theirs]);
  const cut = (text: string) => wordsOf(text.slice(start, text.length - end));
  const parts = [cut(base), cut(ours), cut(theirs)] as const;
  if (parts.some((words) => words.length > MOST_WORDS) || base.includes(BREAK)) return null;
  const [o, a, b] = parts.map(toLines) as [string, string, string];
  const joined = merge3(o, a, b);
  return joined === null ? null : base.slice(0, start) + toText(joined) + base.slice(base.length - end);
}
