// What a selection over the reader's pages holds, page by page: its words,
// read by the same rules as the page's own (join.ts), and its boxes. The
// text layer pdf.js draws has one element for each piece of text, in reading
// order, and a <br> where a line ends.

import type { PDFDocumentProxy } from "pdfjs-dist";

import type { PdfRect } from "../../../lib/vault/types";
import { lineBoxes, pdfRects, type Box, type ClientRect, type Transform } from "./geometry";
import { joinPages, joinPieces, splitWord, type Joined, type Piece } from "./join";
import { readWords, rectsOf, type PageWords } from "./words";

/** The part of a passage that is on one page. */
export interface PagePart {
  page: number;
  rects: PdfRect[];
  text: string;
}

interface LayerText {
  nodes: Text[];
  joined: Joined;
}

/** A place in a layer: which of its texts, and how far into it. */
type Spot = readonly [node: number, offset: number];

const PAGE = ".kasten-pdf-page[data-page]";

/** Where a text stands in the window; nothing when it is not laid out, or runs another way than from left to right once its page is turned
 * by `turned` degrees. */
function placeOf(node: Text, turned: number): Piece["at"] {
  const el = node.parentElement;
  if (!el || ((Number.parseFloat(el.style.getPropertyValue("--rotate")) || 0) + turned) % 360 !== 0) return undefined;
  const r = el.getBoundingClientRect();
  return r.width && r.height ? { start: r.left, end: r.right, base: r.bottom, size: r.height, turn: 0 } : undefined;
}

/** What was read from a layer, kept until the layer is drawn again. */
const known = new WeakMap<Element, LayerText & { first: Node | null; last: Node | null }>();

function textOf(layer: Element): LayerText {
  const kept = known.get(layer);
  if (kept && kept.first === layer.firstChild && kept.last === layer.lastChild) return kept;
  const nodes: Text[] = [];
  const pieces: Piece[] = [];
  const turned = Number(layer.getAttribute("data-main-rotation")) || 0;
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text) {
      nodes.push(node);
      pieces.push({ str: node.data, eol: false, at: placeOf(node, turned), rtl: node.parentElement?.dir === "rtl" || undefined });
    } else if ((node as Element).tagName === "BR" && pieces.length > 0) pieces[pieces.length - 1]!.eol = true;
  }
  const read = { nodes, joined: joinPieces(pieces), first: layer.firstChild, last: layer.lastChild };
  known.set(layer, read);
  return read;
}

/** The first and the last place in `nodes` that `range` takes in. */
function ends(range: Range, nodes: readonly Text[]): { from: Spot; to: Spot } | null {
  let from: Spot | null = null;
  let to: Spot | null = null;
  for (const [i, node] of nodes.entries()) {
    if (!range.intersectsNode(node)) {
      if (to) break;
      continue;
    }
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    if (end <= start) continue;
    from ??= [i, start];
    to = [i, end];
  }
  return from && to ? { from, to } : null;
}

/** The joined text between two places. */
function slice({ text, item, offset }: Joined, from: Spot, to: Spot): string {
  let [start, end] = [-1, 0];
  for (let i = 0; i < text.length; i++) {
    const n = item[i]!;
    if (n < 0) continue;
    if (n > to[0] || (n === to[0] && offset[i]! >= to[1])) break;
    if (n < from[0] || (n === from[0] && offset[i]! < from[1])) continue;
    if (start < 0) start = i;
    end = i + 1;
  }
  return start < 0 ? "" : text.slice(start, end).trim();
}

/** The boxes of the texts between two places, one a line. Each column is joined into lines by itself: two that stand side by side are not one line. */
function boxesOf(nodes: readonly Text[], from: Spot, to: Spot, page: ClientRect): Box[] {
  const columns: DOMRect[][] = [];
  let last: DOMRect | null = null;
  for (let i = from[0]; i <= to[0]; i++) {
    const node = nodes[i]!;
    if (!node.data.trim()) continue;
    const range = document.createRange();
    range.setStart(node, i === from[0] ? from[1] : 0);
    range.setEnd(node, i === to[0] ? to[1] : node.length);
    // Nothing is laid out where the window has no layout, as in tests.
    for (const rect of range.getClientRects?.() ?? []) {
      if (!last || jumps(last, rect)) columns.push([]);
      columns[columns.length - 1]!.push(rect);
      last = rect;
    }
  }
  return columns.flatMap((rects) => lineBoxes(rects, page));
}

/** Whether the next box is in another column: far off on the same line, or back up the page. */
function jumps(a: DOMRect, b: DOMRect): boolean {
  const high = Math.max(a.height, b.height);
  const overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (overlap > 0.5 * Math.min(a.height, b.height)) return b.left - a.right > 3 * high || a.left - b.right > 3 * high;
  return b.top < a.top - high;
}

/** The selection's parts, one for each page it takes words from, with those pages' own rules for spaces and split words.
 * A page that is not drawn has no words here: `completeParts` reads those. */
export function selectionParts(range: Range, sheet: HTMLElement, transformOf: (page: number) => Transform): PagePart[] {
  const parts: PagePart[] = [];
  for (const page of sheet.querySelectorAll<HTMLElement>(PAGE)) {
    const layer = range.intersectsNode(page) ? page.querySelector(".textLayer") : null;
    if (!layer) continue;
    const { nodes, joined } = textOf(layer);
    const spots = ends(range, nodes);
    if (!spots) continue;
    const text = slice(joined, spots.from, spots.to);
    const boxes = text ? boxesOf(nodes, spots.from, spots.to, page.getBoundingClientRect()) : [];
    if (boxes.length > 0) parts.push({ page: Number(page.dataset.page), rects: pdfRects(transformOf(Number(page.dataset.page)), boxes), text });
  }
  return parts;
}

/** The words a selection takes from the pages, for a search: no boxes. */
export function selectedText(range: Range, sheet: ParentNode): string {
  const texts: string[] = [];
  for (const page of sheet.querySelectorAll<HTMLElement>(PAGE)) {
    const layer = range.intersectsNode(page) ? page.querySelector(".textLayer") : null;
    if (!layer) continue;
    const { nodes, joined } = textOf(layer);
    const spots = ends(range, nodes);
    if (spots) texts.push(slice(joined, spots.from, spots.to));
  }
  return joinPages(texts);
}

/** A stretch of a page's words as a part. */
export function partOfWords(words: PageWords, page: number, from = 0, to = words.text.length): PagePart {
  return { page, rects: rectsOf(words, from, to), text: words.text.slice(from, to).trim() };
}

/** `parts` with every page between `from` and `to` that is missing, read from the PDF and taken whole. Without the two pages, those
 * between the first and the last part. A page without words, such as a figure, gives none; a page that cannot be read fails it all, so
 * nothing is left out unsaid. */
export async function completeParts(doc: PDFDocumentProxy, parts: readonly PagePart[], from?: number, to?: number): Promise<PagePart[]> {
  const have = new Map(parts.map((part) => [part.page, part]));
  const first = from ?? Math.min(...have.keys());
  const last = Math.min(to ?? Math.max(...have.keys()), doc.numPages);
  const out: PagePart[] = [];
  for (let page = Math.max(1, first); page <= last; page++) {
    const part = have.get(page) ?? partOfWords(await readWords(doc, page), page);
    if (part.text) out.push(part);
  }
  return out;
}

/** `parts` with each word that a hyphen splits between two pages whole in one of them: wherever a passage is read, its parts are set one
 * after another with a space. The boxes stay, so both halves are marked. It goes where words are left beside it, since every part needs some. */
export function wholeWords(parts: readonly PagePart[]): PagePart[] {
  const out = parts.map((part) => ({ ...part }));
  for (let i = 1; i < out.length; i++) {
    const [a, b] = [out[i - 1]!, out[i]!];
    const split = splitWord(a.text, b.text);
    if (!split) continue;
    if (split.after) [a.text, b.text] = [[split.before, split.word].filter(Boolean).join(" "), split.after];
    else if (split.before) [a.text, b.text] = [split.before, split.word];
  }
  return out;
}
