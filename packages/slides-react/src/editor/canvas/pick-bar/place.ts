// Where the small bar of what is picked goes. It is worked out in screen pixels from the top left of the slide, as the move handle's place is.

import type { Rect } from "@kasten-slides/canvas";

/** How far the bar stands above a block: clear of the round handle that turns it and of the move chip at its corner. */
export const ABOVE_BLOCK = 32;
/** How far it stands from the other sides of a block, clear of the resize handles; and from selected words on every side. */
export const BESIDE = 12;
/** How near the edge of what can be seen it may come. */
const EDGE = 4;

export interface WantedPlace {
  /** The box of what is picked, or of the words selected in an open text box. */
  thing: Rect;
  /** The bar's own size. */
  size: { w: number; h: number };
  /** The part of the slide's surface that can be seen. */
  area: Rect;
  /** The boxes of the words round it, which the bar leaves readable when it can. */
  words: readonly Rect[];
  /** The gap above the thing; `ABOVE_BLOCK` for a block. */
  above?: number;
  /** Whether the bar may stand over the foot of the thing when there is no room round it: a picture that fills the slide, not words. */
  mayCover?: boolean;
}

/** `n` held between `low` and `high`, or in the middle of them when there is no room. */
const hold = (n: number, low: number, high: number): number => (high < low ? (low + high) / 2 : Math.min(Math.max(n, low), high));

const overlap = (a: Rect, b: Rect): number =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/**
 * The bar's top left: above the thing, else below it, else at its right or left, taking the first of these that covers no other words, or
 * the one that covers the least of them. It is never over the thing itself; null when there is nowhere to put it.
 */
export function placeBar({ thing, size, area, words, above = ABOVE_BLOCK, mayCover = false }: WantedPlace): { x: number; y: number } | null {
  const left = area.x + EDGE;
  const top = area.y + EDGE;
  const right = area.x + area.w - EDGE - size.w;
  const bottom = area.y + area.h - EDGE - size.h;
  const x = hold(thing.x + thing.w / 2 - size.w / 2, left, right);
  const y = hold(thing.y, top, bottom);
  // Scrolled out of view, a thing has no bar.
  if (overlap({ ...thing, w: Math.max(thing.w, 1), h: Math.max(thing.h, 1) }, area) === 0) return null;
  const places = [
    { x, y: thing.y - above - size.h },
    { x, y: thing.y + thing.h + BESIDE },
    { x: thing.x + thing.w + BESIDE, y },
    { x: thing.x - BESIDE - size.w, y },
  ].filter((at) => at.x >= left && at.x <= Math.max(right, left) && at.y >= top && at.y <= bottom);
  let best: { x: number; y: number } | null = null;
  let least = Infinity;
  for (const at of places) {
    const covered = words.reduce((sum, box) => sum + overlap({ ...at, ...size }, box), 0);
    if (covered < least) [best, least] = [at, covered];
  }
  if (best || !mayCover) return best;
  return { x, y: hold(thing.y + thing.h - size.h - BESIDE, top, bottom) };
}
