// Finding words in a PDF: every page's text is read once, from the page in
// view on and round, a few at a time, and its matches are counted while the
// rest is still being read. Only the texts are kept, since a book has more
// pages than their pieces and places would fit in memory; where a match
// stands is worked out again for the pages near it (`matchBoxes`).
// Capitals, accents, ligatures and the many kinds of quotes and dashes make
// no difference.

import type { PDFDocumentProxy } from "pdfjs-dist";

import type { PdfRect } from "../../../../lib/vault/types";
import { rectsOf, wordsOf, type PageWords } from "../../pdf/words";

/** What stands for each character when words are compared. */
const plain = new Map<string, string>();

function plainOf(c: string): string {
  let as = plain.get(c);
  if (as === undefined) {
    if (/\s/.test(c)) as = " ";
    else if (/[\u2010-\u2015\u2212]/.test(c)) as = "-";
    else if (/[‘’‚‛′ʼ]/.test(c)) as = "'";
    else if (/[“”„‟″«»]/.test(c)) as = '"';
    else as = c.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "");
    plain.set(c, as);
  }
  return as;
}

/** `text` as it is compared. */
export function fold(text: string): string {
  let out = "";
  for (const c of text) out += plainOf(c);
  return out;
}

/** The same with, for each character of the folded text and its end, where it came from in `text`. */
export function foldWithPlaces(text: string): { folded: string; from: Int32Array } {
  let folded = "";
  const from: number[] = [];
  let at = 0;
  for (const c of text) {
    const as = plainOf(c);
    for (let i = 0; i < as.length; i++) from.push(at);
    folded += as;
    at += c.length;
  }
  from.push(text.length);
  return { folded, from: Int32Array.from(from) };
}

/** What is looked for: the words as typed, and "well-known" also as "wellknown", which a line's end may have made of it. */
export function needlesOf(query: string): string[] {
  const q = fold(query).trim().replace(/ +/g, " ");
  if (!q) return [];
  const joined = q.replace(/(?<=\p{L})-(?=\p{L})/gu, "");
  return joined === q ? [q] : [q, joined];
}

export interface Match {
  start: number;
  length: number;
}

/** The matches in a folded text, from its start. */
export function matchesIn(folded: string, needles: readonly string[]): Match[] {
  const all: Match[] = [];
  for (const needle of needles) for (let at = folded.indexOf(needle); at >= 0; at = folded.indexOf(needle, at + needle.length)) all.push({ start: at, length: needle.length });
  return needles.length > 1 ? all.sort((a, b) => a.start - b.start) : all;
}

function countIn(folded: string, needles: readonly string[]): number {
  let n = 0;
  for (const needle of needles) for (let at = folded.indexOf(needle); at >= 0; at = folded.indexOf(needle, at + needle.length)) n++;
  return n;
}

/** The boxes of each match on a page, one a line. */
export function matchBoxes(words: PageWords, needles: readonly string[]): PdfRect[][] {
  const { folded, from } = foldWithPlaces(words.text);
  return matchesIn(folded, needles).map(({ start, length }) => {
    // Up to the end of the last letter, which may have been folded into several.
    let end = start + length;
    while (end < from.length - 1 && from[end] === from[end - 1]) end++;
    return rectsOf(words, from[start]!, from[end]!);
  });
}

/** The folded text of each page read so far, by its number less one. */
const texts = new WeakMap<PDFDocumentProxy, (string | undefined)[]>();
const textsOf = (doc: PDFDocumentProxy) => {
  let kept = texts.get(doc);
  if (!kept) texts.set(doc, (kept = []));
  return kept;
};

/** A page's folded text, once it was read. */
export const knownText = (doc: PDFDocumentProxy, page: number): string | undefined => textsOf(doc)[page - 1];

export interface Findings {
  /** How many matches each page has, by its number less one; -1 for one not looked at yet. */
  counts: Int32Array;
  total: number;
  done: boolean;
  /** Pages that could not be read. */
  failed: number;
  /** Everything was read and no page has any text: pictures of pages. */
  empty: boolean;
}

/** Pages read at the same time. */
const AT_ONCE = 4;
/** Work at one go, so that typing and scrolling never wait. */
const SLICE_MS = 8;
/** News while pages are read comes at most this often. */
const NEWS_MS = 120;

const rest = () => new Promise<void>((done) => setTimeout(done, 0));

/** Looks through all pages from `first` on and round. `news` hears what was found as soon as there is a first match, then now and then,
 * and once at the end. Stops when `signal` is aborted. */
export async function search(doc: PDFDocumentProxy, needles: readonly string[], first: number, news: (found: Findings) => void, signal: AbortSignal): Promise<void> {
  const pages = doc.numPages;
  const kept = textsOf(doc);
  const order = Array.from({ length: pages }, (_, i) => ((first - 1 + i) % pages) + 1);
  const found: Findings = { counts: new Int32Array(pages).fill(-1), total: 0, done: false, failed: 0, empty: false };
  const reading = new Map<number, Promise<string | null>>();
  const read = (page: number) => {
    const text = doc
      .getPage(page)
      .then((p) => p.getTextContent())
      .then(
        (content) => (kept[page - 1] = fold(wordsOf(content).text)),
        // Counted, and said when nothing was found.
        () => null,
      );
    reading.set(page, text);
  };

  let ahead = 0;
  let told = 0;
  let since = performance.now();
  for (const [i, page] of order.entries()) {
    let text: string | null | undefined = kept[page - 1];
    if (text === undefined) {
      for (ahead = Math.max(ahead, i); ahead < pages && reading.size < AT_ONCE; ahead++) if (kept[order[ahead]! - 1] === undefined) read(order[ahead]!);
      if (!reading.has(page)) read(page);
      text = await reading.get(page)!;
      reading.delete(page);
    }
    if (performance.now() - since > SLICE_MS) {
      await rest();
      since = performance.now();
    }
    if (signal.aborted) return;
    if (text === null) found.failed++;
    const count = text ? countIn(text, needles) : 0;
    found.counts[page - 1] = count;
    const firstMatch = found.total === 0 && count > 0;
    found.total += count;
    if (firstMatch || performance.now() - told > NEWS_MS) {
      told = performance.now();
      news({ ...found, counts: found.counts.slice() });
    }
  }
  news({ ...found, done: true, empty: found.failed === 0 && kept.every((text) => !text) });
}

/** A match: its page, and which of the matches there. */
export interface At {
  page: number;
  index: number;
}

/** The first match at `from` or after it, page by page and round to the start again. Null while the pages up to it are not all read. */
export function firstMatch(doc: PDFDocumentProxy, found: Findings, needles: readonly string[], from: { page: number; offset: number }): At | null {
  const pages = found.counts.length;
  const here = found.counts[from.page - 1] ?? 0;
  if (here > 0) {
    const index = matchesIn(knownText(doc, from.page) ?? "", needles).findIndex((m) => m.start >= from.offset);
    if (index >= 0) return { page: from.page, index };
  }
  for (let i = 1; i <= pages; i++) {
    const page = ((from.page - 1 + i) % pages) + 1;
    const count = found.counts[page - 1]!;
    if (count < 0) return null;
    if (count > 0) return { page, index: 0 };
  }
  return null;
}

/** The match after `at`, or before it, going round. Null when the next page on the way is still to be read. */
export function stepFrom(found: Findings, at: At, by: 1 | -1): At | null {
  const pages = found.counts.length;
  const index = at.index + by;
  if (index >= 0 && index < found.counts[at.page - 1]!) return { page: at.page, index };
  for (let i = 1; i <= pages; i++) {
    const page = ((((at.page - 1 + i * by) % pages) + pages) % pages) + 1;
    const count = found.counts[page - 1]!;
    if (count < 0) return null;
    if (count > 0) return { page, index: by > 0 ? 0 : count - 1 };
  }
  return at;
}

/** Which match it is of all, from 1. */
export function placeOf(found: Findings, at: At): number {
  let before = 0;
  for (let i = 0; i < at.page - 1; i++) before += Math.max(0, found.counts[i]!);
  return before + at.index + 1;
}
