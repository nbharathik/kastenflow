// The sizes of a picture on a slide: how large it starts, and what is cut from it to fill a slot.

import type { Crop } from "@kasten-slides/wasm";

import type { Box } from "../session/types.ts";

/** The least a small picture is shown at, on its longer side, in slide units: a 4-pixel picture is a dot otherwise. */
const LEAST_SIDE = 96;

/** The box a picture of `natural` size starts at on a slide of `slide` units: at most `share` of it, and not too small to see. */
export function preferredBox(natural: { w: number; h: number }, slide: { w: number; h: number }, share = 0.6): Box {
  const scale = Math.min((slide.w * share) / natural.w, (slide.h * share) / natural.h, 1);
  const grow = Math.max(scale, LEAST_SIDE / Math.max(natural.w, natural.h));
  const w = Math.max(1, Math.round(natural.w * grow));
  const h = Math.max(1, Math.round(natural.h * grow));
  return { x: Math.round((slide.w - w) / 2), y: Math.round((slide.h - h) / 2), w, h };
}

/** What to cut from a picture of `natural` size so that it fills a box of `frame`'s shape, centred; null when it already has that shape. */
export function coverCrop(natural: { w: number; h: number }, frame: { w: number; h: number }): Crop | null {
  if (!(natural.w > 0 && natural.h > 0 && frame.w > 0 && frame.h > 0)) return null;
  const picture = natural.w / natural.h;
  const slot = frame.w / frame.h;
  if (!Number.isFinite(picture) || !Number.isFinite(slot) || Math.abs(picture - slot) / slot < 0.005) return null;
  // The part of the picture that shows: the whole of one side, and as much of the other as the slot's shape asks for.
  const cut = picture > slot ? { x: (1 - slot / picture) / 2, y: 0 } : { x: 0, y: (1 - picture / slot) / 2 };
  const round = (n: number) => Math.round(n * 10000) / 10000;
  return { left: round(cut.x), right: round(cut.x), top: round(cut.y), bottom: round(cut.y) };
}
