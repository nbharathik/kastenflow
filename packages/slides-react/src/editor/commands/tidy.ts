// Lining several things up as one: the same size, a tidy row, column or grid, and two that change places. The sums are here, on plain
// boxes, so they are tested with plain numbers; `session/elements.ts` makes one step of undo of what they answer.

import type { Crop } from "@kasten-slides/wasm";

import type { Box } from "../session/types.ts";

/** A thing on the slide and the upright box round it. */
export interface Placed extends Box {
  id: string;
}

export type Places = ReadonlyMap<string, { x: number; y: number }>;

/** The gap between two things that touched or lay over each other; a gap already wider than `LEAST_GAP` is kept. */
const USUAL_GAP = 16;
const LEAST_GAP = 4;

const right = (b: Box): number => b.x + b.w;
const bottom = (b: Box): number => b.y + b.h;
const round = (n: number): number => Math.round(n * 100) / 100;

/** The middle one, so that one thing out of line comes to the others and not the others to it. */
function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? 0;
}

/** The things in rows, from the top: two are in one row when they share at least half of the height of the lower one. */
function rowsOf(things: readonly Placed[]): Placed[][] {
  const rows: Placed[][] = [];
  for (const thing of [...things].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2))) {
    const row = rows.at(-1);
    const shared = row?.every((other) => Math.min(bottom(other), bottom(thing)) - Math.max(other.y, thing.y) >= Math.min(other.h, thing.h) / 2);
    if (row && shared) row.push(thing);
    else rows.push([thing]);
  }
  return rows.map((row) => row.sort((a, b) => a.x + a.w / 2 - (b.x + b.w / 2)));
}

/** Whichever of the tops, the middles and the bottoms are nearest to being in line already: how far down each thing goes for it. */
function lineUp(things: readonly { at: number; size: number }[]): number[] {
  const ways = [0, 0.5, 1].map((share) => {
    const line = median(things.map(({ at, size }) => at + size * share));
    return things.map(({ at, size }) => line - (at + size * share));
  });
  const cost = (moves: readonly number[]): number => moves.reduce((sum, move) => sum + Math.abs(move), 0);
  return ways.reduce((best, way) => (cost(way) < cost(best) - 1e-6 ? way : best));
}

/** Where each starts when they stand one after another with one gap: from the first to the last as they are, else at the usual gap. */
function spread(things: readonly { at: number; size: number }[], room: number): number[] {
  const first = Math.min(...things.map(({ at }) => at));
  const last = Math.max(...things.map(({ at, size }) => at + size));
  const taken = things.reduce((sum, { size }) => sum + size, 0);
  const even = (last - first - taken) / Math.max(things.length - 1, 1);
  const gap = even >= LEAST_GAP ? even : USUAL_GAP;
  const length = taken + gap * (things.length - 1);
  // A row that grew past the edge of the slide is moved back on it, as far as there is room.
  let at = Math.max(Math.min(first, room - length), Math.min(first, 0));
  return things.map(({ size }) => {
    const here = at;
    at += size + gap;
    return here;
  });
}

/**
 * Tidies things up: a row gets one line and equal gaps, a column too, and rows of several become a grid with a column for each place in
 * the row. Nothing changes its size, and what is in line already stays.
 */
export function tidyUp(things: readonly Placed[], slide: { w: number; h: number }): Places {
  const places = new Map<string, { x: number; y: number }>();
  if (things.length < 2) return places;
  const rows = rowsOf(things);
  const across = (row: readonly Placed[]) => row.map(({ x, w }) => ({ at: x, size: w }));
  const down = (row: readonly Placed[]) => row.map(({ y, h }) => ({ at: y, size: h }));
  const [only] = rows;
  if (only && rows.length === 1) {
    const [xs, moves] = [spread(across(only), slide.w), lineUp(down(only))];
    only.forEach((thing, i) => places.set(thing.id, { x: round(xs[i] ?? thing.x), y: round(thing.y + (moves[i] ?? 0)) }));
    return places;
  }
  if (rows.every((row) => row.length === 1)) {
    const column = rows.flat();
    const [ys, moves] = [spread(down(column), slide.h), lineUp(across(column))];
    column.forEach((thing, i) => places.set(thing.id, { x: round(thing.x + (moves[i] ?? 0)), y: round(ys[i] ?? thing.y) }));
    return places;
  }
  const columns = Array.from({ length: Math.max(...rows.map((row) => row.length)) }, (_, i) => {
    const cells = rows.flatMap((row) => row[i] ?? []);
    return { at: median(cells.map(({ x }) => x)), size: Math.max(...cells.map(({ w }) => w)) };
  });
  const heights = rows.map((row) => ({ at: Math.min(...row.map(({ y }) => y)), size: Math.max(...row.map(({ h }) => h)) }));
  const [xs, ys] = [spread(columns, slide.w), spread(heights, slide.h)];
  rows.forEach((row, r) => row.forEach((thing, c) => places.set(thing.id, { x: round(xs[c] ?? thing.x), y: round(ys[r] ?? thing.y) })));
  return places;
}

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
