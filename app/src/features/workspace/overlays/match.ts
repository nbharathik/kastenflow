// Title matching for the palette and finders: whole-word starts beat
// substrings, then the first letters of words ("zm" for "Zettelkasten
// method"), then a word start with one letter wrong, missing, extra or
// swapped. Titles are lower-cased once per notes array, and matching
// scans strings without building a regular expression per note, so
// 10,000 titles take a few milliseconds per keystroke.

import type { NoteMeta } from "../../../lib/vault/types";
import { titleOf } from "../names";
import { openable } from "../tree";

const WORD_BREAK = " -_/:(";

/** `score` for text and query already lower-cased and trimmed; without
 * `fuzzy`, first letters and typos are not tried. */
export function scoreLower(t: string, q: string, fuzzy = true): number {
  if (!q) return 1;
  if (t === q) return 100;
  if (t.startsWith(q)) return 80;
  let at = t.indexOf(q);
  if (at >= 0) {
    for (; at >= 0; at = t.indexOf(q, at + 1)) if (at === 0 || WORD_BREAK.includes(t[at - 1]!)) return 60;
    return 40;
  }
  if (!q.includes(" ")) return fuzzy ? looseScore(t, q) : 0;
  const words = q.split(/\s+/);
  return words.length > 1 && words.every((w) => t.includes(w)) ? 20 : 0;
}

/** First letters and typos, for one word that is not in `t` as it stands. */
const looseScore = (t: string, q: string): number => (initials(t, q) ? 30 : nearWordStart(t, q) ? 25 : 0);

/** Whether `q` is the first letters of some of `t`'s words, in order. */
function initials(t: string, q: string): boolean {
  if (q.length < 2) return false;
  let at = 0;
  for (let i = 0; i < t.length && at < q.length; i++) {
    if ((i === 0 || WORD_BREAK.includes(t[i - 1]!)) && t[i] === q[at]) at++;
  }
  return at === q.length;
}

/** Whether the `len` letters of `t` from `at` become `q` with at most one
 * letter changed, added, dropped or two neighbours swapped. It compares in
 * place: every word of every title passes here on a key that finds little. */
function oneEdit(t: string, at: number, len: number, q: string): boolean {
  const shorter = Math.min(len, q.length);
  let i = 0;
  while (i < shorter && t.charCodeAt(at + i) === q.charCodeAt(i)) i++;
  if (i === shorter) return true;
  let tail = 0;
  while (tail < shorter - i && t.charCodeAt(at + len - 1 - tail) === q.charCodeAt(q.length - 1 - tail)) tail++;
  const left = shorter - i - tail;
  if (len !== q.length) return left <= 0;
  return left === 1 || (left === 2 && t[at + i] === q[i + 1] && t[at + i + 1] === q[i]);
}

/** Whether a word of `t` starts with `q` give or take one typo. Short
 * queries match too much this way, so they are left out. */
export function nearWordStart(t: string, q: string): boolean {
  if (q.length < 4) return false;
  for (let i = 0; i <= t.length - q.length + 1; i++) {
    if (i > 0 && !WORD_BREAK.includes(t[i - 1]!)) continue;
    // One typo leaves one of the first two letters where it was, or swaps them, or moves them by one.
    if (t[i] !== q[0] && t[i + 1] !== q[1] && t[i] !== q[1] && t[i + 1] !== q[0]) continue;
    for (let len = q.length - 1; len <= q.length + 1; len++) if (i + len <= t.length && oneEdit(t, i, len, q)) return true;
  }
  return false;
}

/** Scores `text` for `query`: whole-word starts beat substrings. 0 is no match. */
export const score = (text: string, query: string) => scoreLower(text.toLowerCase(), query.trim().toLowerCase());

export interface Keyed {
  note: NoteMeta;
  /** The title as shown ("Untitled", a journal day's long date), lower-cased. */
  shown: string;
  /** The stored title, lower-cased. */
  title: string;
  /** The letters in both, and those its words start with (`lettersOf`). */
  letters: number;
  starts: number;
}

/** The letters of a text as a set of 32 bits. Two letters may share a bit, so
 * it can only tell what a text does not hold: most titles are ruled out on a
 * key without being read. */
function lettersOf(text: string, starts = false): number {
  let set = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c > 32 && (!starts || i === 0 || WORD_BREAK.includes(text[i - 1]!))) set |= 1 << (c > 96 && c < 123 ? c - 96 : 27 + (c % 5));
  }
  return set;
}

const keyCache = new WeakMap<readonly NoteMeta[], Keyed[]>();
const recentCache = new WeakMap<readonly NoteMeta[], NoteMeta[]>();

/** Openable notes with their lower-cased titles, computed once per list. */
export function searchKeys(notes: readonly NoteMeta[]): Keyed[] {
  let keys = keyCache.get(notes);
  if (!keys) {
    keys = openable(notes).map((note) => {
      const shown = titleOf(note).toLowerCase();
      const title = note.title.toLowerCase();
      const both = shown === title ? title : `${shown} ${title}`;
      return { note, shown, title, letters: lettersOf(both), starts: lettersOf(both, true) };
    });
    keyCache.set(notes, keys);
  }
  return keys;
}

/** Openable notes, last changed first, computed once per list. */
export function byModified(notes: readonly NoteMeta[]): NoteMeta[] {
  let sorted = recentCache.get(notes);
  if (!sorted) {
    sorted = [...openable(notes)].sort((a, b) => b.modified - a.modified);
    recentCache.set(notes, sorted);
  }
  return sorted;
}

export interface Titled {
  note: NoteMeta;
  /** How well the title fits, as `score` counts. */
  s: number;
}

/** The best `limit` notes for `query` by title with how well each fits:
 * among equals those opened lately (`recent`, the last one first), then the
 * last changed. */
export function rankTitles(notes: readonly NoteMeta[], query: string, limit: number, recent: readonly string[] = []): Titled[] {
  const q = query.trim().toLowerCase();
  const found: Titled[] = [];
  const keys = searchKeys(notes);
  const letters = lettersOf(q);
  for (const key of keys) {
    if ((letters & ~key.letters) !== 0) continue;
    const s = scoreLower(key.shown, q, false) || scoreLower(key.title, q, false);
    if (s > 0) found.push({ note: key.note, s });
  }
  // First letters and typos only when plain matching finds too few, which
  // keeps a keystroke over 10,000 titles quick.
  if (found.length < limit && !q.includes(" ")) {
    const plain = new Set(found.map((f) => f.note));
    for (const key of keys) {
      // First letters need every one of them at the start of a word, a typo all but one letter somewhere.
      const lacks = letters & ~key.letters;
      if (((letters & ~key.starts) !== 0 && (lacks & (lacks - 1)) !== 0) || plain.has(key.note)) continue;
      const s = looseScore(key.shown, q) || (key.title === key.shown ? 0 : looseScore(key.title, q));
      if (s > 0) found.push({ note: key.note, s });
    }
  }
  const place = new Map(recent.map((path, i) => [path, i]));
  const at = (note: NoteMeta) => place.get(note.path) ?? recent.length;
  found.sort((a, b) => b.s - a.s || at(a.note) - at(b.note) || b.note.modified - a.note.modified);
  return found.slice(0, limit);
}

/** The best `limit` notes for `query` by title, then by last change. */
export const matchTitles = (notes: readonly NoteMeta[], query: string, limit: number): NoteMeta[] => rankTitles(notes, query, limit).map((f) => f.note);
