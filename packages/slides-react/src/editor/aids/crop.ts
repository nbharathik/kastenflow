// Cropping a picture by dragging the edges of its box. The picture keeps its size and place on the slide: dragging an edge inward hides more
// of it, and the box shrinks to what shows. Dragging outward shows more again, back to the whole picture. Dragging the picture itself moves
// it behind its frame. A crop is written in the picture's own directions; here "left" is what is left on the screen, so a mirrored picture
// has its crop turned over on the way in and on the way out (`mirrored`).

import type { Crop } from "@kasten-slides/wasm";

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Side = "left" | "top" | "right" | "bottom";

/** The most of a picture a crop may hide across: some of it always shows. */
export const MOST_CUT = 0.95;

export const noCrop = (crop: Crop | null | undefined): Required<Pick<Crop, Side>> => ({ left: crop?.left ?? 0, top: crop?.top ?? 0, right: crop?.right ?? 0, bottom: crop?.bottom ?? 0 });

/** The whole picture, uncropped, in slide units: where it would be if nothing were hidden. */
export function wholePicture(box: Box, crop: Crop | null | undefined): Box {
  const c = noCrop(crop);
  const w = box.w / (1 - c.left - c.right);
  const h = box.h / (1 - c.top - c.bottom);
  return { x: box.x - c.left * w, y: box.y - c.top * h, w, h };
}

const round = (n: number): number => Math.round(n * 10000) / 10000;

const nothingCut = (c: Crop): boolean => c.left === 0 && c.top === 0 && c.right === 0 && c.bottom === 0;

/** The crop of a mirrored picture as it is seen, or, from that, as it is kept: the same turn both ways. */
export function mirrored(crop: Crop | null | undefined, flips: { flipH?: boolean; flipV?: boolean }): Crop | null {
  if (!crop) return null;
  const c = noCrop(crop);
  return { left: flips.flipH ? c.right : c.left, right: flips.flipH ? c.left : c.right, top: flips.flipV ? c.bottom : c.top, bottom: flips.flipV ? c.top : c.bottom };
}

/** The part of the whole picture that a crop leaves, in slide units. */
function shownOf(whole: Box, c: Crop): Box {
  return { x: round(whole.x + c.left * whole.w), y: round(whole.y + c.top * whole.h), w: round(whole.w * (1 - c.left - c.right)), h: round(whole.h * (1 - c.top - c.bottom)) };
}

/**
 * Where a box measured along the edges of `was` goes on the slide when `was` is turned by `degrees`: a box turns about its own middle, so
 * one with another middle has to be set down where the turn of the old one took it, or the picture would jump.
 */
export function turnedWith(box: Box, was: Box, degrees: number | null | undefined): Box {
  if (!degrees) return box;
  const t = (degrees * Math.PI) / 180;
  const cx = was.x + was.w / 2;
  const cy = was.y + was.h / 2;
  const dx = box.x + box.w / 2 - cx;
  const dy = box.y + box.h / 2 - cy;
  return { ...box, x: round(cx + dx * Math.cos(t) - dy * Math.sin(t) - box.w / 2), y: round(cy + dx * Math.sin(t) + dy * Math.cos(t) - box.h / 2) };
}

/** The box of a picture given another crop (as it is kept), the picture staying as large and where it is. */
export function boxForCrop(box: Box, element: { crop?: Crop | null; flipH?: boolean; flipV?: boolean; rotation?: number | null }, next: Crop | null): Box {
  const whole = wholePicture(box, mirrored(element.crop, element));
  return turnedWith(shownOf(whole, noCrop(mirrored(next, element))), box, element.rotation);
}

/** The crop after the picture is moved by `dx`, `dy` slide units behind its frame, as far as there is picture to show. */
export function movePicture(box: Box, crop: Crop | null | undefined, dx: number, dy: number): Crop | null {
  const c = noCrop(crop);
  const whole = wholePicture(box, crop);
  const x = Math.min(Math.max(dx / whole.w, -c.right), c.left);
  const y = Math.min(Math.max(dy / whole.h, -c.bottom), c.top);
  const next = { left: round(c.left - x), top: round(c.top - y), right: round(c.right + x), bottom: round(c.bottom + y) };
  return nothingCut(next) ? null : next;
}

/**
 * The box and the crop after the edge `side` is dragged to `at` (a position on the slide, along the axis the edge moves on). The cut is kept
 * between none and what leaves a sliver, and the opposite edge stays where it is.
 */
export function cropEdge(box: Box, crop: Crop | null | undefined, side: Side, at: number): { box: Box; crop: Crop | null } {
  const c = noCrop(crop);
  const whole = wholePicture(box, crop);
  const horizontal = side === "left" || side === "right";
  const start = horizontal ? whole.x : whole.y;
  const size = horizontal ? whole.w : whole.h;
  const opposite = c[side === "left" ? "right" : side === "right" ? "left" : side === "top" ? "bottom" : "top"];
  const fromStart = side === "left" || side === "top";
  const wanted = fromStart ? (at - start) / size : (start + size - at) / size;
  const cut = round(Math.min(Math.max(wanted, 0), MOST_CUT - opposite));
  const next = { ...c, [side]: cut };
  return { box: shownOf(whole, next), crop: nothingCut(next) ? null : next };
}
