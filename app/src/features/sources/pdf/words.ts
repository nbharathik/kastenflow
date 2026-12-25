// The words of a PDF's page, with where each of them stands: what a
// selection, a search and a highlight read again from its boxes all rest on.
// pdf.js says how wide a piece of text is, not where each letter in it is;
// inside a piece the places are reckoned from how wide letters usually are.

import type { PDFDocumentProxy } from "pdfjs-dist";
import type { TextContent, TextItem } from "pdfjs-dist/types/src/display/api";

import { setCapped, touch } from "../../../lib/lru";
import type { PdfRect } from "../../../lib/vault/types";
import { CJK, joinPieces, type Piece } from "./join";

/** A piece of text on the page. */
export interface WordItem {
  str: string;
  /** Its box in PDF points. */
  box: PdfRect;
  rtl?: boolean;
  /** Which way it runs, in degrees; not given for upright text. */
  turn?: 90 | 180 | 270;
}

export interface PageWords {
  /** The page's text: line ends as one space, words split by a hyphen at a line end joined. */
  text: string;
  /** For each character of `text`: its item and the place in that item's `str`, or -1 for a space that was put in. */
  item: Int32Array;
  offset: Int32Array;
  items: readonly WordItem[];
}

/** How far letters reach under and over their baseline, as parts of their size. */
const UNDER = 0.22;
const OVER = 0.78;

function placed(item: TextItem, vertical: boolean): { word: WordItem; piece: Piece } {
  const { str, dir, hasEOL } = item;
  const rtl = dir === "rtl" || undefined;
  const t = item.transform as number[] | undefined;
  if (!t || !(item.width || item.height)) return { word: { str, box: [t?.[4] ?? 0, t?.[5] ?? 0, t?.[4] ?? 0, t?.[5] ?? 0], rtl }, piece: { str, eol: Boolean(hasEOL), rtl } };
  const [a, b, c, d, x, y] = t as [number, number, number, number, number, number];
  const size = Math.hypot(c, d) || Math.hypot(a, b) || item.height;
  const long = Math.abs(vertical ? item.height : item.width);
  // Text at an odd angle is taken by the nearest side.
  const turn = vertical ? 270 : ((((Math.round(Math.atan2(b, a) / (Math.PI / 2)) * 90) % 360) + 360) % 360);
  const [under, over] = vertical ? [size / 2, size / 2] : [size * UNDER, size * OVER];
  const [box, start, base]: [PdfRect, number, number] =
    turn === 90
      ? [[x - over, y, x + under, y + long], y, x]
      : turn === 180
        ? [[x - long, y - over, x, y + under], -x, y]
        : turn === 270
          ? [[x - under, y - long, x + over, y], -y, x]
          : [[x, y - under, x + long, y + over], x, y];
  return {
    word: { str, box, rtl, turn: turn === 0 ? undefined : (turn as 90 | 180 | 270) },
    piece: { str, eol: Boolean(hasEOL), rtl, at: { start, end: start + long, base, size, turn } },
  };
}

/** The words of a page from its text content. */
export function wordsOf(content: TextContent): PageWords {
  const all = content.items.filter((item): item is TextItem => "str" in item).map((item) => placed(item, Boolean(content.styles?.[item.fontName]?.vertical)));
  return { ...joinPieces(all.map((x) => x.piece)), items: all.map((x) => x.word) };
}

const KEPT_PAGES = 24;
const read = new WeakMap<PDFDocumentProxy, Map<number, Promise<PageWords>>>();

/** The words of page `page` (from 1); the pages read last are kept. */
export function readWords(doc: PDFDocumentProxy, page: number): Promise<PageWords> {
  let pages = read.get(doc);
  if (!pages) read.set(doc, (pages = new Map()));
  const known = touch(pages, page);
  if (known) return known;
  const words = doc
    .getPage(page)
    .then((p) => p.getTextContent())
    .then(wordsOf);
  setCapped(pages, page, words, KEPT_PAGES);
  // A page that could not be read is tried again the next time.
  words.catch(() => pages.get(page) === words && pages.delete(page));
  return words;
}

/** How wide the letters of an ordinary face are, in thousandths of their size: near enough for a box. */
const WIDTHS: readonly [string, number][] = [
  ["ijl'|", 222],
  [" ftI.,:;/!’‘", 278],
  ["r()[]-“”", 333],
  ["ckvsxyzJ", 500],
  ["FTZ", 611],
  ["ABEKPSVXY", 667],
  ["wCDHNRU", 722],
  ["GOQ", 778],
  ["mM", 833],
  ["W—", 960],
];
const widths = new Map(WIDTHS.flatMap(([letters, width]) => [...letters].map((c) => [c, width] as const)));

function weight(c: string): number {
  if (CJK.test(c)) return 1000;
  // Marks stand over their letter.
  return widths.get(c) ?? (/\p{M}/u.test(c) ? 0 : (widths.get(c.normalize("NFD")[0]!) ?? 556));
}

/** Where each letter of a piece begins, from 0 to 1; one more entry for its end. */
function cuts(str: string): number[] {
  const at = [0];
  for (const c of str.split("")) at.push(at[at.length - 1]! + weight(c));
  const all = at[at.length - 1]! || 1;
  return at.map((n) => n / all);
}

/** The box of a part of a piece, between two of its cuts. */
function partBox({ box: [x1, y1, x2, y2], rtl, turn }: WordItem, from: number, to: number): PdfRect {
  if (rtl) [from, to] = [1 - to, 1 - from];
  const [w, h] = [x2 - x1, y2 - y1];
  if (turn === 90) return [x1, y1 + h * from, x2, y1 + h * to];
  if (turn === 270) return [x1, y2 - h * to, x2, y2 - h * from];
  if (turn === 180) return [x2 - w * to, y1, x2 - w * from, y2];
  return [x1 + w * from, y1, x1 + w * to, y2];
}

/** One box a line for the characters of `words.text` from `from` to `to`. */
export function rectsOf(words: PageWords, from: number, to: number): PdfRect[] {
  const boxes: { box: PdfRect; upright: boolean }[] = [];
  const end = Math.min(to, words.text.length);
  for (let i = Math.max(0, from); i < end; ) {
    const n = words.item[i]!;
    let [low, high] = [Infinity, -1];
    for (; i < end && words.item[i] === n; i++) {
      low = Math.min(low, words.offset[i]!);
      high = Math.max(high, words.offset[i]! + 1);
    }
    const item = words.items[n];
    if (!item || !item.str.slice(low, high).trim()) continue;
    const at = cuts(item.str);
    boxes.push({ box: partBox(item, at[low]!, at[high]!), upright: item.turn === undefined || item.turn === 180 });
  }
  return joinLines(boxes);
}

/** Boxes in reading order, with those that stand side by side on a line made one. */
export function joinLines(boxes: readonly { box: PdfRect; upright: boolean }[]): PdfRect[] {
  const lines: { box: PdfRect; upright: boolean }[] = [];
  for (const { box, upright } of boxes) {
    const last = lines[lines.length - 1];
    if (last && last.upright === upright && follows(last.box, box, upright)) last.box = [Math.min(last.box[0], box[0]), Math.min(last.box[1], box[1]), Math.max(last.box[2], box[2]), Math.max(last.box[3], box[3])];
    else lines.push({ box, upright });
  }
  return lines.map(({ box }) => box.map((n) => Math.round(n * 100) / 100) as PdfRect);
}

/** Whether two boxes are on one line and near each other: not two columns. */
function follows(a: PdfRect, b: PdfRect, upright: boolean): boolean {
  const [lo, hi, start, end] = upright ? [1, 3, 0, 2] : [0, 2, 1, 3];
  const high = Math.min(a[hi]! - a[lo]!, b[hi]! - b[lo]!);
  const overlap = Math.min(a[hi]!, b[hi]!) - Math.max(a[lo]!, b[lo]!);
  const apart = Math.max(a[start]!, b[start]!) - Math.min(a[end]!, b[end]!);
  return overlap > 0.5 * high && apart < 3 * high;
}

const NAMES = /[\p{L}\p{N}\p{M}]+(?:['’][\p{L}\p{N}\p{M}]+)*/gu;

/** What boxes on the page cover. A word is taken whole when most of it is covered: a box drawn by hand, or a place reckoned, may cut a letter. */
export function textInRects(words: PageWords, rects: readonly PdfRect[]): string {
  const { text, item, offset, items } = words;
  const covered = new Uint8Array(text.length);
  let [n, at]: [number, number[]] = [-1, []];
  for (let i = 0; i < text.length; i++) {
    if (item[i]! < 0) continue;
    if (item[i] !== n) at = cuts(items[(n = item[i]!)]!.str);
    const [x1, y1, x2, y2] = partBox(items[n]!, at[offset[i]!]!, at[offset[i]! + 1]!);
    const [x, y] = [(x1 + x2) / 2, (y1 + y2) / 2];
    if (x2 - x1 + (y2 - y1) > 0 && rects.some((r) => x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3])) covered[i] = 1;
  }
  for (const word of text.matchAll(NAMES)) {
    if (CJK.test(word[0])) continue;
    const [from, to] = [word.index, word.index + word[0].length];
    let count = 0;
    for (let i = from; i < to; i++) count += covered[i]!;
    covered.fill(count * 2 >= to - from ? 1 : 0, from, to);
  }
  let out = "";
  let last = -1;
  for (let i = 0; i < text.length; i++) {
    if (!covered[i]) continue;
    const missed = text.slice(last + 1, i);
    // Spaces and signs between two covered words belong to them; words left out are a gap.
    if (last >= 0 && missed) out += /[\p{L}\p{N}]/u.test(missed) || missed.length > 4 ? " " : missed;
    out += text[i];
    last = i;
  }
  return out.replace(/ +/g, " ").trim();
}
