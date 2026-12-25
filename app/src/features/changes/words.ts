// Two pieces of text compared word by word.

import { alignSequences } from "../pages/markdown/align";

export type WordKind = "same" | "added" | "removed";

export interface WordRun {
  kind: WordKind;
  text: string;
  /** Where it starts: in the old text for what is the same or removed, and in the new one for what is the same or added. */
  before: number;
  after: number;
}

/** Words, runs of space, and every other sign by itself. Writing without spaces is compared letter by letter. */
const TOKENS = /[\p{L}\p{M}\p{N}_'’]+|\s+|[^\p{L}\p{M}\p{N}_'’\s]/gu;
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
/** Past this many words a side, what is between the first and last same word is taken as rewritten. */
const MOST = 2000;

export function wordsIn(text: string): string[] {
  const found = text.match(TOKENS) ?? [];
  return NO_SPACES.test(text) ? found.flatMap((word) => (NO_SPACES.test(word) ? [...word] : [word])) : found;
}

const isWord = (token: string) => /[\p{L}\p{N}]/u.test(token);

/** How to get from `before` to `after`, in runs: what was removed comes before what took its place. */
export function wordDiff(before: string, after: string): WordRun[] {
  if (before === after) return before === "" ? [] : [{ kind: "same", text: before, before: 0, after: 0 }];
  const a = wordsIn(before);
  const b = wordsIn(after);
  const match = a.length > MOST || b.length > MOST ? edges(a, b) : alignSequences(a, b, Object.is);
  // A lone space or comma kept between two changed words reads worse than one longer change.
  bridge(a, match);
  const runs: WordRun[] = [];
  let [i, j, atA, atB] = [0, 0, 0, 0];
  const put = (kind: WordKind, text: string) => {
    if (text === "") return;
    const last = runs.at(-1);
    if (last?.kind === kind) last.text += text;
    else runs.push({ kind, text, before: atA, after: atB });
    if (kind !== "added") atA += text.length;
    if (kind !== "removed") atB += text.length;
  };
  while (i < a.length || j < b.length) {
    let gone = "";
    while (i < a.length && match[i]! < 0) gone += a[i++]!;
    put("removed", gone);
    let come = "";
    const until = i < a.length ? match[i]! : b.length;
    while (j < until) come += b[j++]!;
    put("added", come);
    if (i < a.length) {
      put("same", a[i++]!);
      j++;
    }
  }
  return runs;
}

/** Only what both ends share. */
function edges(a: readonly string[], b: readonly string[]): number[] {
  const match = new Array<number>(a.length).fill(-1);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) match[start] = start++;
  for (let i = a.length - 1, j = b.length - 1; i >= start && j >= start && a[i] === b[j]; i--, j--) match[i] = j;
  return match;
}

/** Lets go of matches that hold no word and stand between two changes. */
function bridge(a: readonly string[], match: number[]): void {
  let i = 0;
  while (i < a.length) {
    if (match[i]! < 0) {
      i++;
      continue;
    }
    let end = i + 1;
    while (end < a.length && match[end] === match[end - 1]! + 1) end++;
    const changedOnBothSides = i > 0 && end < a.length;
    if (changedOnBothSides && !a.slice(i, end).some(isWord)) match.fill(-1, i, end);
    i = end;
  }
}

/** How many words one text has that the other has not, by how often each comes. */
export function countWords(before: string, after: string): { added: number; removed: number } {
  const seen = new Map<string, number>();
  let added = 0;
  let removed = 0;
  for (const word of wordsIn(before)) if (isWord(word)) seen.set(word, (seen.get(word) ?? 0) + 1);
  for (const word of wordsIn(after)) {
    if (!isWord(word)) continue;
    const left = seen.get(word) ?? 0;
    if (left > 0) seen.set(word, left - 1);
    else added++;
  }
  for (const left of seen.values()) removed += left;
  return { added, removed };
}

/** How alike two texts are, from 0 (no word in common) to 1. */
export function likeness(before: string, after: string): number {
  const count = (text: string) => wordsIn(text).filter(isWord).length;
  const all = count(before) + count(after);
  if (all === 0) return before.trim() === after.trim() ? 1 : 0;
  const { added, removed } = countWords(before, after);
  return 1 - (added + removed) / all;
}
