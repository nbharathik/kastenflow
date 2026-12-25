// Where each slide sits in the grid. The tiles all have one size and are laid
// out on a fixed grid, so the page a tile is on, which thumbnails are near the
// window and where a dragged slide would land all come from these numbers.

import type { Deck } from "@kasten-slides/wasm";

import { FRAME, thumbHeight } from "../filmstrip/model.ts";
import { type Spot, planMove } from "../filmstrip/reorder.ts";

/** The width of a thumbnail. */
export const TILE_W = 260;
/** The width of a tile: the thumbnail and its border. */
export const OUTER_W = TILE_W + FRAME;
/** Room under a thumbnail for its number. */
export const LABEL_H = 30;
export const GAP_X = 24;
export const GAP_Y = 16;
/** Room round the grid, inside the scroller. */
export const PAD = 28;

export const PITCH_X = OUTER_W + GAP_X;

export interface GridGeometry {
  columns: number;
  /** The height of a thumbnail with its border. */
  frameHeight: number;
  /** The height of a tile: the thumbnail, its border and the label. */
  tileHeight: number;
  pitchY: number;
  /** The width of the grid. */
  width: number;
}

/** How many tiles fit across a scroller `width` pixels wide. */
export function columnsFor(width: number): number {
  return Math.max(1, Math.floor((width - 2 * PAD + GAP_X) / PITCH_X));
}

export function geometryOf(size: Deck["size"], scrollerWidth: number): GridGeometry {
  const columns = columnsFor(scrollerWidth);
  const frameHeight = thumbHeight(size, TILE_W) + FRAME;
  const tileHeight = frameHeight + LABEL_H;
  return { columns, frameHeight, tileHeight, pitchY: tileHeight + GAP_Y, width: columns * PITCH_X - GAP_X };
}

/** Where the tile at `index` starts, from the top left of the grid. */
export function tileAt(index: number, geometry: GridGeometry): { left: number; top: number; row: number; column: number } {
  const row = Math.floor(index / geometry.columns);
  const column = index % geometry.columns;
  return { left: column * PITCH_X, top: row * geometry.pitchY, row, column };
}

/**
 * The gap a point over the grid is at, from its place relative to the grid's
 * top left: over the left half of a tile it is the gap before that tile, over
 * the right half the gap after it, and past the last tile the end.
 */
export function spotAt(x: number, y: number, count: number, geometry: GridGeometry): Spot {
  const rows = Math.max(1, Math.ceil(count / geometry.columns));
  const column = Math.min(Math.max(Math.floor((x + GAP_X / 2) / PITCH_X), 0), geometry.columns - 1);
  const row = Math.min(Math.max(Math.floor((y + GAP_Y / 2) / geometry.pitchY), 0), rows - 1);
  const index = row * geometry.columns + column;
  if (index >= count) return { gap: count };
  return x - column * PITCH_X < OUTER_W / 2 ? { gap: index } : { gap: index + 1 };
}

/**
 * Where the tiles go while `dragged` slides are in the hand and would land before the slide at `gap`: every other tile goes to the place
 * it would have after the drop, so the places that stay empty are where the slides land. A tile that stays is not named.
 */
export function gridShifts(order: readonly string[], dragged: readonly string[], gap: number, geometry: GridGeometry, copy = false): Map<string, { x: number; y: number }> {
  const shifts = new Map<string, { x: number; y: number }>();
  if (copy) {
    for (const [i, id] of order.entries()) {
      if (i < gap) continue;
      const [a, b] = [tileAt(i, geometry), tileAt(i + dragged.length, geometry)];
      shifts.set(id, { x: b.left - a.left, y: b.top - a.top });
    }
    return shifts;
  }
  const plan = planMove(order, dragged, gap);
  if (!plan.changed) return shifts;
  const lifted = new Set(plan.ids);
  const was = new Map(order.map((id, i) => [id, i]));
  for (const [i, id] of plan.result.entries()) {
    const from = was.get(id) ?? i;
    if (lifted.has(id) || from === i) continue;
    const [a, b] = [tileAt(from, geometry), tileAt(i, geometry)];
    shifts.set(id, { x: b.left - a.left, y: b.top - a.top });
  }
  return shifts;
}
