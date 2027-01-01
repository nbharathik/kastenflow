// Where each bar of the timeline stands, and which of them are in view: a
// timeline of thousands draws the bars on screen and a little beyond, the
// rest are only known by their place. Pure functions, unit tested.

import type { Count, Entries } from "../entries";
import type { Item, Lane } from "./items";
import type { Rows } from "./keys";
import { boxOf, packRows, type Scale } from "./layout";
import { nameWidth } from "./names";

/** The scale's height (`--tl-head`), a row's height, and the room above and below a lane's rows. */
export const HEAD = 52;
export const ROW_H = 34;
export const LANE_PAD = 6;

/** Fewer bars than this are drawn whole: leaving some out would save nothing. */
const WHOLE = 80;

/** What stands around a name: its icon, and the room at both its sides. */
const AROUND = 22 + 16;
/** A bar this wide holds a longer name too, which then ends in "…". */
const ENOUGH = 180;
/** A name beside its bar is no wider than this (timeline-bars.css). */
export const MOST_NAME = 260;
/** The room kept after a short bar, or the name beside it, for the icon that opens the page beside. */
const OPENS = 32;
/** From this width on that icon stands in the bar. */
const HOLDS = 140;

export interface PlacedBar {
  item: Item;
  row: number;
  /** The pixels it takes across the grid, with a name that stands beside it. */
  left: number;
  right: number;
  centre: number;
  /** Its name has room in it. */
  inside: boolean;
  /** So has the icon that opens the page beside. */
  holds: boolean;
}

export interface PlacedLane {
  lane: Lane;
  /** Where its track starts in the grid, and how tall it is. */
  top: number;
  height: number;
  /** The bars shown: those in the first rows, as many as the view asks for. */
  bars: PlacedBar[];
  count: Count;
}

/** Every lane's bars in rows that do not overlap. Where a view shows only its first rows, `most` of them are kept in each lane, and the bars named in `kept` wherever they stand. */
export function placeLanes(lanes: readonly Lane[], from: string, scale: Scale, { most, kept }: Pick<Entries, "most" | "kept"> = { most: Infinity, kept: [] }): PlacedLane[] {
  let top = HEAD;
  return lanes.map((lane) => {
    const all = lane.items.map((item) => {
      const { start, end } = item.dates!;
      const box = boxOf(start, end, from, scale);
      const name = Math.min(nameWidth(item.title) + AROUND, MOST_NAME);
      const point = end === null || end < start;
      const inside = !point && box.width >= Math.min(name, ENOUGH);
      const holds = inside && box.width >= HOLDS;
      const right = box.left + box.width;
      return { id: item.id, item, left: box.left, right: inside ? (holds ? right : right + OPENS) : right + name + OPENS, centre: box.left + box.width / 2, inside, holds };
    });
    let bars = all;
    let { rows, count } = packRows(all);
    if (count > most) {
      bars = all.filter(({ id }) => rows.get(id)! < most || kept.includes(id));
      ({ rows, count } = packRows(bars));
    }
    const placed = { lane, top, height: count * ROW_H + LANE_PAD * 2, bars: bars.map(({ id, ...bar }) => ({ ...bar, row: rows.get(id)! })), count: { total: all.length, left: all.length - bars.length } };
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
