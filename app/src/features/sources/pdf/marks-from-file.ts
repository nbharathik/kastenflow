// The marks another app left in a PDF (highlighted, underlined, struck out),
// as highlights to copy: their boxes, the words under them, the comment, and
// the nearest of our colours. The PDF is only read, never changed.

import type { PDFDocumentProxy } from "pdfjs-dist";

import type { HighlightColor, Highlight, NewHighlight, PdfRect } from "../../../lib/vault/types";
import { idle } from "./idle";
import { joinLines, readWords, textInRects } from "./words";

/** What is used of pdf.js's annotation. */
interface Annotation {
  subtype?: string;
  quadPoints?: ArrayLike<number> | null;
  rect?: ArrayLike<number>;
  color?: ArrayLike<number> | null;
  contents?: string;
  contentsObj?: { str?: string };
  overlaidText?: string;
}

const KINDS = new Set(["Highlight", "Underline", "StrikeOut", "Squiggly"]);
/** Pages looked at in one go. */
const AT_ONCE = 4;
/** What the vault takes for one highlight. */
const MAX_RECTS = 1000;
const MAX_TEXT = 20_000;

/** Where our colours stand on the colour wheel. */
const HUES: readonly [HighlightColor, number][] = [
  ["yellow", 50],
  ["green", 130],
  ["blue", 210],
  ["purple", 275],
  ["pink", 335],
];

/** The nearest of our colours; greys and marks without a colour are yellow. */
export function nearestColor(rgb: ArrayLike<number> | null | undefined): HighlightColor {
  if (!rgb || rgb.length < 3) return "yellow";
  const [r, g, b] = [rgb[0]!, rgb[1]!, rgb[2]!];
  const [high, low] = [Math.max(r, g, b), Math.min(r, g, b)];
  const range = high - low;
  if (range < 16) return "yellow";
  const hue = 60 * (high === r ? (g - b) / range : high === g ? 2 + (b - r) / range : 4 + (r - g) / range);
  const away = (other: number) => Math.abs(((hue - other + 540) % 360) - 180);
  return HUES.reduce((best, next) => (away(next[1]) < away(best[1]) ? next : best))[0];
}

/** The mark's boxes, one a line: from its corners, four points for each stretch. */
function rectsOfMark({ quadPoints, rect }: Annotation): PdfRect[] {
  const boxes: PdfRect[] = [];
  const around = (points: ArrayLike<number>, from: number, count: number) => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = from; i < from + count; i += 2) {
      xs.push(points[i]!);
      ys.push(points[i + 1]!);
    }
    const box: PdfRect = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    if (box.every(Number.isFinite) && box[2] > box[0] && box[3] > box[1]) boxes.push(box);
  };
  if (quadPoints && quadPoints.length >= 8) for (let i = 0; i + 8 <= quadPoints.length; i += 8) around(quadPoints, i, 8);
  else if (rect?.length === 4) around(rect, 0, 4);
  return joinLines(boxes.map((box) => ({ box, upright: true }))).slice(0, MAX_RECTS);
}

const area = (r: PdfRect) => (r[2] - r[0]) * (r[3] - r[1]);
const shared = (a: PdfRect, b: PdfRect) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
const bare = (text: string) => text.replace(/[\s\-\u2010\u2011\u00ad]+/g, "").toLowerCase();

type Marked = Pick<Highlight, "page" | "rects" | "text">;

/** Whether two marks are on the same words: most of the smaller one is covered. */
function same(a: Marked, b: Marked): boolean {
  if (a.page !== b.page) return false;
  let both = 0;
  for (const x of a.rects) for (const y of b.rects) both += shared(x, y);
  const size = (m: Marked) => m.rects.reduce((sum, r) => sum + area(r), 0);
  return both > 0.6 * Math.max(size(a), size(b)) || (both > 0 && bare(a.text) === bare(b.text));
}

/** The marks not among `have`, each of them once. */
export function notAmong<T extends Marked>(marks: readonly T[], have: readonly Marked[]): T[] {
  const pages = new Map<number, Marked[]>();
  for (const h of have) pages.set(h.page, [...(pages.get(h.page) ?? []), h]);
  return marks.filter((mark) => {
    const there = pages.get(mark.page) ?? [];
    if (there.some((h) => same(mark, h))) return false;
    pages.set(mark.page, [...there, mark]);
    return true;
  });
}

async function marksOn(doc: PDFDocumentProxy, number: number): Promise<NewHighlight[]> {
  const page = await doc.getPage(number);
  const found = ((await page.getAnnotations({ intent: "display" })) as Annotation[]).filter((a) => KINDS.has(a.subtype ?? ""));
  if (found.length === 0) return [];
  const words = await readWords(doc, number);
  return found.flatMap((mark): NewHighlight[] => {
    const rects = rectsOfMark(mark);
    // Where the words cannot be read by their places, pdf.js may know what lies under the mark.
    const text = (textInRects(words, rects) || (mark.overlaidText ?? "").replace(/\s+/g, " ").trim()).slice(0, MAX_TEXT);
    // A mark over a picture has no words, and a highlight is a quote.
    if (rects.length === 0 || !text) return [];
    const comment = (mark.contentsObj?.str ?? mark.contents ?? "").replace(/\r\n?/g, "\n").trim().slice(0, MAX_TEXT);
    // Some apps put the marked words themselves where a comment goes.
    return [{ page: number, rects, text, color: nearestColor(mark.color), comment: comment && bare(comment) !== bare(text) ? comment : null }];
  });
}

/** The marks other apps left in the PDF that are not among the highlights yet, page by page and from the top. Read while the window is
 * idle, a few pages at a time; given up with an AbortError when `signal` is aborted. A page that cannot be read gives none. */
export async function marksInFile(doc: PDFDocumentProxy, have: readonly Highlight[], signal?: AbortSignal): Promise<NewHighlight[]> {
  const marks: NewHighlight[] = [];
  for (let first = 1; first <= doc.numPages; first += AT_ONCE) {
    await idle();
    signal?.throwIfAborted();
    const pages = Array.from({ length: Math.min(AT_ONCE, doc.numPages - first + 1) }, (_, i) => first + i);
    // What one broken page has cannot be offered; the others' marks can.
    for (const found of await Promise.all(pages.map((page) => marksOn(doc, page).catch((): NewHighlight[] => [])))) marks.push(...found.sort((a, b) => b.rects[0]![3] - a.rects[0]![3]));
  }
  signal?.throwIfAborted();
  return notAmong(marks, have);
}
