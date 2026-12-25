// Lining several things up as one: two that change places, and a picture cut to another shape. The sums are here, on plain
// boxes, so they are tested with plain numbers; `session/elements.ts` makes one step of undo of what they answer.

import type { Crop } from "@kasten-slides/wasm";

import type { Box } from "../session/types.ts";

/** A thing on the slide and the upright box round it. */
export interface Placed extends Box {
  id: string;
}

export type Places = ReadonlyMap<string, { x: number; y: number }>;

const right = (b: Box): number => b.x + b.w;
const bottom = (b: Box): number => b.y + b.h;
const round = (n: number): number => Math.round(n * 100) / 100;

/** Two things change places. Side by side, they go on filling the same length with the same gap between them, whatever their sizes. */
export function swapped(a: Placed, b: Placed): Places {
  const along = (a1: number, a2: number, b1: number, b2: number): [number, number] => {
    if (a2 <= b1) return [b2 - (a2 - a1), a1];
    if (b2 <= a1) return [b1, a2 - (b2 - b1)];
    return [b1, a1];
  };
  const [ax, bx] = along(a.x, right(a), b.x, right(b));
  const [ay, by] = along(a.y, bottom(a), b.y, bottom(b));
  return new Map([
    [a.id, { x: round(ax), y: round(ay) }],
    [b.id, { x: round(bx), y: round(by) }],
  ]);
}

/** The cut that lets a picture shown at `from` fill `to` with nothing in it squashed: more is taken off the sides it has too much of, evenly. */
export function cutFor(crop: Crop, from: { w: number; h: number }, to: { w: number; h: number }): Crop {
  const [have, want] = [from.w / from.h, to.w / to.h];
  const [wide, high] = [1 - crop.left - crop.right, 1 - crop.top - crop.bottom];
  if (!(have > 0) || !(want > 0) || Math.abs(have - want) < 1e-6) return crop;
  const tidy = (n: number): number => Math.round(n * 10000) / 10000;
  if (want < have) {
    const off = (wide * (1 - want / have)) / 2;
    return { ...crop, left: tidy(crop.left + off), right: tidy(crop.right + off) };
  }
  const off = (high * (1 - have / want)) / 2;
  return { ...crop, top: tidy(crop.top + off), bottom: tidy(crop.bottom + off) };
}
