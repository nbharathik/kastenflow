import { describe, expect, it } from "vitest";

import type { NoteMeta } from "../../../../lib/vault/types";
import { addDays } from "../../../../lib/dates";
import type { Item, Lane } from "./items";
import { neighbour } from "./keys";
import { DAY_WIDTH } from "./layout";
import { barsIn, drawnWhole, LANE_PAD, MOST_NAME, placeLanes, ROW_H, rowsOf } from "./place";

const from = "2026-01-01";
const item = (n: number, start: string, end: string | null): Item => ({ id: `n${n}`, note: { path: `n${n}` } as NoteMeta, title: `Note ${n}`, dates: { start, end }, reversed: false, locked: false });
/** `count` bars of ten days over two years, in two lanes. */
const many = (count: number): Lane[] => {
  const items = Array.from({ length: count }, (_, i) => {
    const start = addDays(from, (i * 37) % 730);
    return item(i, start, i % 9 === 0 ? null : addDays(start, 9));
  });
  return [0, 1].map((lane) => ({ key: String(lane), label: `Lane ${lane}`, items: items.filter((_, i) => i % 2 === lane) }));
};

describe("the bars in view", () => {
  const placed = placeLanes(many(3000), from, "month");

  it("draws a screenful of thousands, wherever one looks", () => {
    expect(drawnWhole(placed)).toBe(false);
    for (const [left, top] of [[0, 0], [4000, 0], [4000, 1200]] as const) {
      const area = { left, right: left + 1700, top, bottom: top + 1200 };
      const drawn = placed.flatMap((lane) => barsIn(lane, area, [], false));
      expect(drawn.length).toBeGreaterThan(20);
      expect(drawn.length).toBeLessThan(600);
      // Nothing that touches the area is left out.
      const touching = placed.flatMap(({ top: at, bars }) =>
        bars.filter((b) => b.left < area.right && b.right > area.left && at + LANE_PAD + b.row * ROW_H < area.bottom && at + LANE_PAD + (b.row + 1) * ROW_H > area.top),
      );
      expect(drawn).toEqual(touching);
    }
  });

  it("keeps the focused and the carried bar, and draws a short timeline whole", () => {
    const nowhere = { left: -9000, right: -8000, top: 0, bottom: 10 };
    expect(placed.flatMap((lane) => barsIn(lane, nowhere, ["n5", null, undefined, "n8"], false)).map((b) => b.item.id)).toEqual(["n8", "n5"]);
    expect(placed.flatMap((lane) => barsIn(lane, null, ["n5"], false))).toHaveLength(1);
    const few = placeLanes(many(40), from, "month");
    expect(drawnWhole(few)).toBe(true);
    expect(few.flatMap((lane) => barsIn(lane, null, [], true))).toHaveLength(40);
  });

  it("puts the lanes under one another and no two bars of a row over each other", () => {
    expect(placed[1]!.top).toBe(placed[0]!.top + placed[0]!.height);
    for (const { bars } of placed) {
      const rows = new Map<number, typeof bars>();
      for (const bar of bars) rows.set(bar.row, [...(rows.get(bar.row) ?? []), bar]);
      for (const row of rows.values()) {
        row.sort((a, b) => a.left - b.left);
        for (let i = 1; i < row.length; i++) expect(row[i]!.left).toBeGreaterThan(row[i - 1]!.right);
      }
    }
  });

  it("has a name in its bar where there is room, else beside it, with a place for the icon that opens the page beside", () => {
    const named = (title: string, start: string, end: string | null): Item => ({ ...item(1, start, end), id: title, title });
    const [lane] = placeLanes([{ key: "", label: "", items: [named("Short", from, addDays(from, 29)), named("A day", from, from), named("Marker", from, null), named("Long ".repeat(60).trim(), from, addDays(from, 29)), named("Long in short ".repeat(60).trim(), from, addDays(from, 6))] }], from, "month");
    const bars = new Map(lane!.bars.map((bar) => [bar.item.id.split(" ").slice(0, 3).join(" "), bar]));
    const day = DAY_WIDTH.month;
    expect(bars.get("Short")).toMatchObject({ inside: true, holds: true, left: 0, right: 30 * day });
    // What stands at a bar's side takes its room from the next bar of the row.
    for (const beside of ["A day", "Marker"]) {
      expect(bars.get(beside)).toMatchObject({ inside: false, holds: false });
      expect(bars.get(beside)!.right).toBeGreaterThan(day * 2);
    }
    // A long name is cut in a bar wide enough to hold its start, and beside one that is not.
    expect(bars.get("Long Long Long")).toMatchObject({ inside: true, right: 30 * day });
    expect(bars.get("Long in short")!.inside).toBe(false);
    expect(bars.get("Long in short")!.right).toBeLessThanOrEqual(7 * day + MOST_NAME + 40);
  });

  it("keeps a lane to its first rows, with the bars that are to stay, and says how many are left out", () => {
    const same = Array.from({ length: 9 }, (_, n) => item(n, from, addDays(from, 20)));
    const lanes: Lane[] = [{ key: "a", label: "A", items: same }, { key: "b", label: "B", items: [item(20, from, null)] }];
    const all = placeLanes(lanes, from, "month");
    expect(all[0]!.bars).toHaveLength(9);
    expect(all[0]!.count).toEqual({ total: 9, left: 0 });
    const some = placeLanes(lanes, from, "month", { most: 3, kept: ["n7"] });
    expect(some[0]!.bars.map((bar) => [bar.item.id, bar.row])).toEqual([["n0", 0], ["n1", 1], ["n2", 2], ["n7", 3]]);
    expect(some.map((lane) => lane.count)).toEqual([{ total: 9, left: 5 }, { total: 1, left: 0 }]);
    // The next lane moves up by as much.
    expect(all[1]!.top - some[1]!.top).toBe(5 * ROW_H);
  });

  it("finds a neighbour that is not drawn", () => {
    const rows = rowsOf(placed);
    expect(rows.flat()).toHaveLength(3000);
    const [one, two] = [rows[0]![0]!, rows[0]![1]!];
    expect(neighbour(rows, one.id, "right")).toBe(two.id);
    expect(neighbour(rows, one.id, "last")).toBe(rows[0]!.at(-1)!.id);
  });
});
