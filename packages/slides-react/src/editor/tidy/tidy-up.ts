// Tidying up: things that stand nearly in a row, a column or a grid are put exactly there, with one size where theirs were nearly the same
// and one gap between them. Nothing changes places with its neighbour, and everything stays on the slide.

import type { Box } from "../../theme/index.ts";
import { type Piece, type Size, evenSizes, median } from "./sizes.ts";
import { type Stand, standsOf } from "./stand.ts";

export type { Piece } from "./sizes.ts";

export interface Tidied {
  kind: Stand["kind"];
  /** Where every piece goes, in the order they were given. */
  boxes: Box[];
  /** Whether that is anywhere else than where it was. */
  moved: boolean;
}

/** The gap where things overlapped and have none, and the least a gap is squeezed to so that all stays inside the outer box. */
const GAP = 16;
const LEAST_GAP = 8;
/** Lines that begin within this many units of each other begin together. */
const SNAP = 16;
/** A place less than this many units away is the same place to the eye. */
const STILL = 0.5;

const round = (n: number): number => Math.round(n * 100) / 100;
const clamp = (at: number, size: number, page: number): number => (size > page ? at : Math.min(Math.max(at, 0), page - size));
const turnBox = (box: Box): Box => ({ x: box.y, y: box.x, w: box.h, h: box.w });

/** The same piece with across and down exchanged, so that a column is worked out as a row. */
const turnPiece = (piece: Piece): Piece => ({
  ...piece,
  box: turnBox(piece.box),
  ...(piece.keep ? { keep: { w: piece.keep.h ?? false, h: piece.keep.w ?? false } } : {}),
  ...(piece.fits ? { fits: (w: number, h: number) => piece.fits!(h, w) } : {}),
});

interface Span {
  from: number;
  size: number;
}

/** Puts spans on one line, by the edge (or the middle) on which they already agree best. */
function onOneLine(spans: readonly Span[], sizes: readonly number[]): { from: number[]; before: Span; after: Span } {
  const parts = [0, 0.5, 1].map((part) => {
    const at = spans.map((span) => span.from + span.size * part);
    return { part, at: median(at), spread: Math.max(...at) - Math.min(...at) };
  });
  const best = parts.reduce((a, b) => (b.spread < a.spread - 0.01 ? b : a));
  const place = (list: readonly number[]) => list.map((size) => best.at - size * best.part);
  const over = (from: readonly number[], list: readonly number[]): Span => {
    const start = Math.min(...from);
    return { from: start, size: Math.max(...from.map((at, i) => at + list[i]!)) - start };
  };
  const from = place(sizes);
  const old = spans.map((span) => span.size);
  return { from, before: over(place(old), old), after: over(from, sizes) };
}

const gapsOf = (spans: readonly Span[]): number[] => spans.slice(1).map((span, i) => span.from - spans[i]!.from - spans[i]!.size);

/** The gap to keep: the middle one, in whole units unless all are the same already. */
function gapFor(gaps: readonly number[]): number {
  if (gaps.length === 0) return 0;
  const middle = median(gaps);
  if (middle < 0) {
    const open = gaps.filter((gap) => gap > 0);
    return open.length > 0 ? Math.round(median(open)) : GAP;
  }
  return gaps.every((gap) => Math.abs(gap - middle) <= STILL) ? round(middle) : Math.round(middle);
}

/** Where spans of these sizes begin with `gap` between them, inside the room they had if they can be and on the page in any case; null when the page is too small. */
function spread(spans: readonly Span[], sizes: readonly number[], gap: number, page: number, start = spans[0]!.from): number[] | null {
  const between = sizes.length - 1;
  const filled = sizes.reduce((sum, size) => sum + size, 0);
  const room = Math.max(...spans.map((span) => span.from + span.size)) - spans[0]!.from;
  let step = gap;
  if (between > 0 && filled + step * between > room + STILL) step = Math.max(Math.floor((room - filled) / between), Math.min(step, LEAST_GAP));
  if (between > 0 && filled + step * between > page) step = Math.floor((page - filled) / between);
  if (between > 0 && step < 0) return null;
  let at = clamp(start, filled + step * between, page);
  return sizes.map((size) => {
    const from = at;
    at += size + step;
    return from;
  });
}

/** The beginnings of lines, those near each other made one. */
function snapped(starts: readonly number[]): number[] {
  const order = starts.map((_, i) => i).sort((a, b) => starts[a]! - starts[b]!);
  const out = [...starts];
  for (let i = 0; i < order.length; ) {
    const lot = order.slice(i).filter((n) => starts[n]! - starts[order[i]!]! <= SNAP);
    const at = median(lot.map((n) => starts[n]!));
    for (const n of lot) out[n] = at;
    i += lot.length;
  }
  return out;
}

/** The pieces laid out in rows: each row on one line, the rows and what is in them with even gaps. `turned` says that these are columns lying down. */
function inRows(pieces: readonly Piece[], rows: readonly number[][], columns: number[][] | null, page: Size, turned: boolean): Box[] | null {
  // The side a picture takes from its neighbours is the one across the line, in a grid the height.
  const sizes = evenSizes(pieces, rows, columns ?? rows, columns !== null, "h");
  const x = pieces.map((piece) => piece.box.x);
  const y = pieces.map((piece) => piece.box.y);

  const down = rows.map((row) => onOneLine(row.map((i) => ({ from: pieces[i]!.box.y, size: pieces[i]!.box.h })), row.map((i) => sizes[i]!.h)));
  const before = down.map((line) => line.before);
  const tops = spread(before, down.map((line) => line.after.size), gapFor(gapsOf(before)), page.h);
  if (!tops) return null;
  rows.forEach((row, r) => row.forEach((i, k) => (y[i] = down[r]!.from[k]! - down[r]!.after.from + tops[r]!)));

  if (columns) {
    const over = columns.map((column) => onOneLine(column.map((i) => ({ from: pieces[i]!.box.x, size: pieces[i]!.box.w })), column.map((i) => sizes[i]!.w)));
    const was = over.map((line) => line.before);
    const lefts = spread(was, over.map((line) => line.after.size), gapFor(gapsOf(was)), page.w);
    if (!lefts) return null;
    columns.forEach((column, c) => column.forEach((i, k) => (x[i] = over[c]!.from[k]! - over[c]!.after.from + lefts[c]!)));
  } else {
    const spans = rows.map((row) => row.map((i) => ({ from: pieces[i]!.box.x, size: pieces[i]!.box.w })));
    const gap = gapFor(spans.flatMap(gapsOf));
    const starts = rows.length > 1 ? snapped(spans.map((line) => line[0]!.from)) : [spans[0]![0]!.from];
    for (const [r, row] of rows.entries()) {
      const lefts = spread(spans[r]!, row.map((i) => sizes[i]!.w), gap, page.w, starts[r]);
      if (!lefts) return null;
      row.forEach((i, k) => (x[i] = lefts[k]!));
    }
  }
  return pieces.map((_, i) => {
    const box = { x: round(x[i]!), y: round(y[i]!), w: round(sizes[i]!.w), h: round(sizes[i]!.h) };
    return turned ? turnBox(box) : box;
  });
}

function layOut(pieces: readonly Piece[], stand: Stand, page: Size): Box[] | null {
  if (stand.along === "x") return inRows(pieces, stand.lines, stand.across, page, false);
  return inRows(pieces.map(turnPiece), stand.lines, null, { w: page.h, h: page.w }, true);
}

const differs = (a: Box, b: Box): boolean => (["x", "y", "w", "h"] as const).some((side) => Math.abs(a[side] - b[side]) > STILL);

/** Where these pieces go when they are tidied up, or null when they stand in no order that can be told or the page has no room for one. */
export function tidyUp(pieces: readonly Piece[], page: Size): Tidied | null {
  for (const stand of standsOf(pieces.map((piece) => piece.box))) {
    let boxes = layOut(pieces, stand, page);
    if (!boxes) continue;
    // One size made equal can bring another near it: a second look settles that, so that tidying what is tidy does nothing.
    for (let i = 0; i < 3; i++) {
      const again = layOut(pieces.map((piece, n) => ({ ...piece, box: boxes![n]! })), stand, page);
      if (!again || !again.some((box, n) => differs(box, boxes![n]!))) break;
      boxes = again;
    }
    return { kind: stand.kind, boxes, moved: boxes.some((box, i) => differs(box, pieces[i]!.box)) };
  }
  return null;
}
