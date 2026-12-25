// Where each bar of the timeline stands, and which of them are in view: a
// timeline of thousands draws the bars on screen and a little beyond, the
// rest are only known by their place. Pure functions, unit tested.

import type { Item, Lane } from "./items";
import type { Rows } from "./keys";
import { DAY_WIDTH, boxOf, packRows, type Scale } from "./layout";

/** The scale's height (`--tl-head`), a row's height, and the room above and below a lane's rows. */
const HEAD = 52;
export const ROW_H = 30;
export const LANE_PAD = 6;

/** Fewer bars than this are drawn whole: leaving some out would save nothing. */
const WHOLE = 80;

/** The room a marker's title takes beside it, estimated from its length. */
const labelRoom = (title: string) => Math.min(180, title.length * 7) + 18;

export interface PlacedBar {
  item: Item;
  row: number;
  /** The pixels it takes across the grid, a marker's title included. */
  left: number;
  right: number;
  centre: number;
}

export interface PlacedLane {
  lane: Lane;
  /** Where its track starts in the grid, and how tall it is. */
  top: number;
  height: number;
  bars: PlacedBar[];
}

/** Every lane's bars in rows that do not overlap. */
export function placeLanes(lanes: readonly Lane[], from: string, scale: Scale): PlacedLane[] {
  let top = HEAD;
  return lanes.map((lane) => {
    const boxes = lane.items.map((item) => {
      const { start, end } = item.dates!;
      const box = boxOf(start, end, from, scale);
      const point = end === null || end < start;
      return { id: item.id, item, left: box.left, right: box.left + (point ? DAY_WIDTH[scale] + labelRoom(item.title) : box.width), centre: box.left + box.width / 2 };
    });
    const { rows, count } = packRows(boxes);
    const placed = { lane, top, height: count * ROW_H + LANE_PAD * 2, bars: boxes.map(({ id, ...box }) => ({ ...box, row: rows.get(id)! })) };
    top += placed.height;
    return placed;
  });
}

/** All rows from top to bottom, the bars of each from left to right, for the arrow keys. */
export function rowsOf(placed: readonly PlacedLane[]): Rows {
  return placed.flatMap(({ bars }) => {
    const rows: { id: string; centre: number }[][] = [[]];
    for (const { item, row, centre } of bars) {
      while (rows.length <= row) rows.push([]);
      rows[row]!.push({ id: item.id, centre });
    }
    for (const row of rows) row.sort((a, b) => a.centre - b.centre);
    return rows;
  });
}

/** A part of the grid, in pixels from its corner, without the lane labels. */
export interface Area {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The bars of a lane to draw: those in `area`, and those in `always` (the focused bar, a carried one). */
export function barsIn({ top, bars }: PlacedLane, area: Area | null, always: readonly (string | null | undefined)[], whole: boolean): PlacedBar[] {
  if (whole) return bars;
  return bars.filter((bar) => {
    const y = top + LANE_PAD + bar.row * ROW_H;
    return (area !== null && bar.right > area.left && bar.left < area.right && y + ROW_H > area.top && y < area.bottom) || always.includes(bar.item.id);
  });
}

/** Whether a timeline is small enough to draw every bar. */
export const drawnWhole = (placed: readonly PlacedLane[]): boolean => placed.reduce((sum, { bars }) => sum + bars.length, 0) <= WHOLE;
