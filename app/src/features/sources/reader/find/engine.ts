// Finding words in a PDF: every page's text is read once, from the page in
// view on and round, a few at a time, and its matches are counted while the
// rest is still being read. Only the texts are kept, since a book has more
// pages than their pieces and places would fit in memory; where a match
// stands is worked out again for the pages near it (`matchBoxes`).
// Accents, ligatures and the many kinds of quotes and dashes make no
// difference, nor do capitals unless they are asked for.

import type { PDFDocumentProxy } from "pdfjs-dist";

import type { PdfRect } from "../../../../lib/vault/types";
import { NO_OPTIONS, type FindOptions } from "../../../pages/editor/find/options";
import { rectsOf, wordsOf, type PageWords } from "../../pdf/words";

/** What stands for each character when words are compared, and the same with its capitals. */
const plain = new Map<string, string>();
const plainCased = new Map<string, string>();

function plainOf(c: string, cased: boolean): string {
  const known = cased ? plainCased : plain;
  let as = known.get(c);
  if (as === undefined) {
    if (/\s/.test(c)) as = " ";
    else if (/[\u2010-\u2015\u2212]/.test(c)) as = "-";
    else if (/[‘’‚‛′ʼ]/.test(c)) as = "'";
    else if (/[“”„‟″«»]/.test(c)) as = '"';
    else {
      const letters = c.normalize("NFKD");
      as = (cased ? letters : letters.toLowerCase()).replace(/\p{M}/gu, "");
    }
    known.set(c, as);
  }
  return as;
}

/** `text` as it is compared; `cased` keeps its capitals. */
export function fold(text: string, cased = false): string {
  let out = "";
  for (const c of text) out += plainOf(c, cased);
  return out;
}

/** The same with, for each character of the folded text and its end, where it came from in `text`. */
export function foldWithPlaces(text: string, cased = false): { folded: string; from: Int32Array } {
  let folded = "";
  const from: number[] = [];
  let at = 0;
  for (const c of text) {
    const as = plainOf(c, cased);
    for (let i = 0; i < as.length; i++) from.push(at);
    folded += as;
    at += c.length;
  }
  from.push(text.length);
  return { folded, from: Int32Array.from(from) };
}

/** What is looked for: the words as typed, and "well-known" also as "wellknown", which a line's end may have made of it. */
export function needlesOf(query: string, { matchCase }: FindOptions = NO_OPTIONS): string[] {
  const q = fold(query, matchCase).trim().replace(/ +/g, " ");
  if (!q) return [];
  const joined = q.replace(/(?<=\p{L})-(?=\p{L})/gu, "");
  return joined === q ? [q] : [q, joined];
}

export interface Match {
  start: number;
  length: number;
}

const WORD_BEFORE = /[\p{L}\p{N}_]$/u;
const WORD_AFTER = /^[\p{L}\p{N}_]/u;

/** Tells of each match in a folded text, needle by needle. */
function eachMatch(folded: string, needles: readonly string[], whole: boolean, found: (start: number, length: number) => void): void {
  for (const needle of needles) {
    const { length } = needle;
    for (let at = folded.indexOf(needle); at >= 0; at = folded.indexOf(needle, at + length)) {
      if (whole && (WORD_BEFORE.test(folded.slice(Math.max(0, at - 2), at)) || WORD_AFTER.test(folded.slice(at + length, at + length + 2)))) continue;
      found(at, length);
    }
  }
}

/** The matches in a folded text, from its start. */
export function matchesIn(folded: string, needles: readonly string[], { wholeWord }: FindOptions = NO_OPTIONS): Match[] {
  const all: Match[] = [];
  eachMatch(folded, needles, wholeWord, (start, length) => all.push({ start, length }));
  return needles.length > 1 ? all.sort((a, b) => a.start - b.start) : all;
}

function countIn(folded: string, needles: readonly string[], { wholeWord }: FindOptions): number {
  let n = 0;
  eachMatch(folded, needles, wholeWord, () => n++);
  return n;
}

/** The boxes of each match on a page, one a line. */
export function matchBoxes(words: PageWords, needles: readonly string[], options: FindOptions = NO_OPTIONS): PdfRect[][] {
  const { folded, from } = foldWithPlaces(words.text, options.matchCase);
  return matchesIn(folded, needles, options).map(({ start, length }) => {
    // Up to the end of the last letter, which may have been folded into several.
    let end = start + length;
    while (end < from.length - 1 && from[end] === from[end - 1]) end++;
    return rectsOf(words, from[start]!, from[end]!);
  });
}

/** A page's text folded, with its capitals and without. */
interface PageText {
  plain: string;
  cased: string;
}

/** The texts of each page read so far, by its number less one. */
const texts = new WeakMap<PDFDocumentProxy, (PageText | undefined)[]>();
const textsOf = (doc: PDFDocumentProxy) => {
  let kept = texts.get(doc);
  if (!kept) texts.set(doc, (kept = []));
  return kept;
};
const textFor = (text: PageText, { matchCase }: FindOptions) => (matchCase ? text.cased : text.plain);

/** A page's folded text, once it was read. */
export function knownText(doc: PDFDocumentProxy, page: number, options: FindOptions = NO_OPTIONS): string | undefined {
  const text = textsOf(doc)[page - 1];
  return text && textFor(text, options);
}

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
export async function search(doc: PDFDocumentProxy, needles: readonly string[], first: number, news: (found: Findings) => void, signal: AbortSignal, options: FindOptions = NO_OPTIONS): Promise<void> {
  const pages = doc.numPages;
  const kept = textsOf(doc);
  const order = Array.from({ length: pages }, (_, i) => ((first - 1 + i) % pages) + 1);
  const found: Findings = { counts: new Int32Array(pages).fill(-1), total: 0, done: false, failed: 0, empty: false };
  const reading = new Map<number, Promise<PageText | null>>();
  const read = (page: number) => {
    const text = doc
      .getPage(page)
      .then((p) => p.getTextContent())
      .then(
        (content) => {
          const { text } = wordsOf(content);
          return (kept[page - 1] = { plain: fold(text), cased: fold(text, true) });
        },
        // Counted, and said when nothing was found.
        () => null,
      );
    reading.set(page, text);
  };

  let ahead = 0;
  let told = 0;
  let since = performance.now();
  for (const [i, page] of order.entries()) {
    let text: PageText | null | undefined = kept[page - 1];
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
    const count = text ? countIn(textFor(text, options), needles, options) : 0;
    found.counts[page - 1] = count;
    const firstMatch = found.total === 0 && count > 0;
    found.total += count;
    if (firstMatch || performance.now() - told > NEWS_MS) {
      told = performance.now();
      news({ ...found, counts: found.counts.slice() });
    }
  }
  news({ ...found, done: true, empty: found.failed === 0 && kept.every((text) => !text?.plain) });
}

/** A match: its page, and which of the matches there. */
export interface At {
  page: number;
  index: number;
}

/** The first match at `from` or after it, page by page and round to the start again. Null while the pages up to it are not all read. */
export function firstMatch(doc: PDFDocumentProxy, found: Findings, needles: readonly string[], from: { page: number; offset: number }, options: FindOptions = NO_OPTIONS): At | null {
  const pages = found.counts.length;
  const here = found.counts[from.page - 1] ?? 0;
  if (here > 0) {
    const index = matchesIn(knownText(doc, from.page, options) ?? "", needles, options).findIndex((m) => m.start >= from.offset);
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
