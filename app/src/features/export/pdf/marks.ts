// What a page is made of once it was read: marks that know how to paint themselves, each with its place in the order of reading.

import { boxPath, pdfNumber as n, svgPath, type Box, type Corners, type Paint, type PdfPage, type Tag } from "@kasten-slides/react/export-kit";

import { faded, paintOf } from "./colour";
import type { Slice } from "./flow";

export interface Mark {
  /** Its place in the order of reading. */
  n: number;
  tag: Tag | null;
  /** Paints it, `dy` below where it was measured. */
  draw?(page: PdfPage, dy: number): void;
  link?: { box: Box; href: string; words: string };
  /** Paints the part of a ground or a border that is on one sheet. */
  frame?(page: PdfPage, slice: Slice & { dy: number }): void;
}

const px = (value: string): number => Number.parseFloat(value) || 0;

interface Edge {
  width: number;
  paint: Paint;
}

/** The ground and the borders of an element, or null when it has none. */
export function groundOf(style: CSSStyleDeclaration, alpha: number): { ground: Paint | null; edges: [Edge, Edge, Edge, Edge]; corners: Corners } | null {
  const fill = faded(paintOf(style.backgroundColor), alpha);
  const edge = (side: "Top" | "Right" | "Bottom" | "Left"): Edge => {
    const kind = style[`border${side}Style`];
    return { width: kind === "none" || kind === "hidden" ? 0 : px(style[`border${side}Width`]), paint: faded(paintOf(style[`border${side}Color`]), alpha) };
  };
  const edges: [Edge, Edge, Edge, Edge] = [edge("Top"), edge("Right"), edge("Bottom"), edge("Left")];
  const ground = fill[3] > 0 ? fill : null;
  if (!ground && !edges.some((e) => e.width > 0 && e.paint[3] > 0)) return null;
  return { ground, edges, corners: [px(style.borderTopLeftRadius), px(style.borderTopRightRadius), px(style.borderBottomRightRadius), px(style.borderBottomLeftRadius)] };
}

type Ground = NonNullable<ReturnType<typeof groundOf>>;

/** Paints a ground and its borders. On a sheet where the box goes on, its open end has no border and no round corners. */
export function paintGround(page: PdfPage, { ground, edges, corners }: Ground, box: Box, first = true, last = true): void {
  const [top, right, bottom, left] = edges;
  const round: Corners = [first ? corners[0] : 0, first ? corners[1] : 0, last ? corners[2] : 0, last ? corners[3] : 0];
  if (ground) page.box(box, ground, round);
  const same = edges.every((e) => e.width === top.width && e.paint.join() === top.paint.join());
  if (same && first && last && top.width > 0) {
    const half = top.width / 2;
    page.line(boxPath({ x: box.x + half, y: box.y + half, w: box.w - top.width, h: box.h - top.width }, round.map((r) => Math.max(0, r - half)) as unknown as Corners), top.paint, top.width);
    return;
  }
  const bar = (edge: Edge, x: number, y: number, w: number, h: number) => {
    if (edge.width > 0 && edge.paint[3] > 0) page.box({ x, y, w, h }, edge.paint);
  };
  if (first) bar(top, box.x, box.y, box.w, top.width);
  if (last) bar(bottom, box.x, box.y + box.h - bottom.width, box.w, bottom.width);
  bar(left, box.x, box.y, left.width, box.h);
  bar(right, box.x + box.w - right.width, box.y, right.width, box.h);
}

const drawnBorders = new WeakMap<PdfPage, Set<string>>();

/** Paints a cell of a table whose neighbours share its borders: each lies half in either, and is drawn once. */
export function paintCell(page: PdfPage, { ground, edges }: Ground, { x, y, w, h }: Box, first = true, last = true): void {
  const [top, right, bottom, left] = edges.map((e) => e.width / 2) as [number, number, number, number];
  if (ground) page.box({ x: x + left, y: y + top, w: w - left - right, h: h - top - bottom }, ground);
  const drawn = drawnBorders.get(page) ?? new Set<string>();
  drawnBorders.set(page, drawn);
  const bar = (edge: Edge, bx: number, by: number, bw: number, bh: number) => {
    const key = [bx, by, bw, bh].map((v) => Math.round(v)).join();
    if (edge.width <= 0 || edge.paint[3] <= 0 || drawn.has(key)) return;
    drawn.add(key);
    page.box({ x: bx, y: by, w: bw, h: bh }, edge.paint);
  };
  // The upright ones stop where the level ones are, so that no corner is painted twice.
  if (first) bar(edges[0], x - left, y - top, w + left + right, edges[0].width);
  if (last) bar(edges[2], x - left, y + h - bottom, w + left + right, edges[2].width);
  bar(edges[3], x - left, y + top, edges[3].width, h - top - bottom);
  bar(edges[1], x + w - right, y + top, edges[1].width, h - top - bottom);
}

/** The tick of a checked box. */
export function paintTick(page: PdfPage, box: Box, paint: Paint): void {
  const at = (x: number, y: number) => `${n(box.x + box.w * x)} ${n(box.y + box.h * y)}`;
  page.line(`${at(0.25, 0.52)} m ${at(0.43, 0.7)} l ${at(0.76, 0.32)} l`, paint, box.w * 0.13, { round: true });
}

/** The sign before an open toggle. */
export function paintOpen(page: PdfPage, x: number, y: number, paint: Paint): void {
  page.shape(`${n(x - 5)} ${n(y - 4)} m ${n(x + 5)} ${n(y - 4)} l ${n(x)} ${n(y + 4)} l h`, paint);
}

export function paintBullet(page: PdfPage, kind: string, x: number, y: number, size: number, paint: Paint): void {
  const r = size * 0.17;
  const box = { x: x - r, y: y - r, w: r * 2, h: r * 2 };
  if (kind === "square") page.box(box, paint);
  else if (kind === "circle") page.line(boxPath(box, [r, r, r, r]), paint, size / 16);
  else page.box(box, paint, [r, r, r, r]);
  // Copied and read aloud like the sign it is.
  page.hiddenText([{ text: "\u2022", x: x - r, y: y - size * 0.5, w: r * 2, h: size }]);
}

/** Paints the lines and shapes of an SVG a formula is drawn with (roots, braces, strikes), cut off at `clip`. */
export function svgPainter(svg: SVGSVGElement, paint: Paint, clip: Box | null): ((page: PdfPage, dy: number) => void) | null {
  const box = svg.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return null;
  const view = svg.viewBox.baseVal;
  const has = view !== null && view.width > 0 && view.height > 0;
  let [sx, sy] = has ? [box.width / view.width, box.height / view.height] : [1, 1];
  let [tx, ty] = [box.left, box.top];
  if (has) {
    const fit = svg.getAttribute("preserveAspectRatio") ?? "xMidYMid meet";
    if (!fit.startsWith("none")) {
      sx = sy = fit.includes("slice") ? Math.max(sx, sy) : Math.min(sx, sy);
      const place = (name: string, room: number) => (fit.includes(`${name}Min`) ? 0 : fit.includes(`${name}Max`) ? room : room / 2);
      tx += place("x", box.width - view.width * sx);
      ty += place("Y", box.height - view.height * sy);
    }
    tx -= view.x * sx;
    ty -= view.y * sy;
  }
  const shapes = [...svg.querySelectorAll<SVGPathElement>("path")].map((path) => svgPath(path.getAttribute("d") ?? "")).filter(Boolean);
  const lines = [...svg.querySelectorAll<SVGLineElement>("line")].map((line) => ({
    path: `${n(line.x1.baseVal.value)} ${n(line.y1.baseVal.value)} m ${n(line.x2.baseVal.value)} ${n(line.y2.baseVal.value)} l`,
    width: px(line.ownerDocument.defaultView!.getComputedStyle(line).strokeWidth),
  }));
  if (shapes.length + lines.length === 0) return null;
  const cut = clip ?? { x: box.left, y: box.top, w: box.width, h: box.height };
  return (page, dy) =>
    page.within(`${boxPath({ ...cut, y: cut.y + dy })} W n ${n(sx, 6)} 0 0 ${n(sy, 6)} ${n(tx)} ${n(ty + dy)} cm`, () => {
      for (const shape of shapes) page.shape(shape, paint);
      for (const line of lines) page.line(line.path, paint, line.width);
    });
}

const letters = (value: number): string => (value > 26 ? letters(Math.floor((value - 1) / 26)) : "") + String.fromCharCode(97 + ((value - 1) % 26));

function roman(value: number): string {
  let out = "";
  for (const [size, sign] of [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]] as const)
    for (; value >= size; value -= size) out += sign;
  return out;
}

/** What stands before an item of a numbered list. */
export function numberOf(kind: string, value: number): string {
  if (value < 1) return `${value}.`;
  if (/alpha|latin/.test(kind)) return `${kind.startsWith("upper") ? letters(value).toUpperCase() : letters(value)}.`;
  if (kind.endsWith("roman")) return `${kind.startsWith("upper") ? roman(value).toUpperCase() : roman(value)}.`;
  return `${value}.`;
}
