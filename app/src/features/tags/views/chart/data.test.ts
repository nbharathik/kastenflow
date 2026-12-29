import { describe, expect, it } from "vitest";

import type { NoteMeta, TagSchema, TagView } from "../../../../lib/vault/types";
import { metaFor } from "../../../workspace/preview/note-meta";
import { chartOf, numbersOf } from "./data";

const schema: TagSchema = {
  name: "expense",
  color: null,
  path: "tags/expense.yaml",
  views: [],
  properties: [
    { key: "status", type: "select", options: ["Open", "Paid", "Late"] },
    { key: "price", type: "number", options: [] },
    { key: "day", type: "date", options: [] },
    { key: "who", type: "multi_select", options: [] },
  ],
};
const page = (n: number, props: Record<string, unknown>): NoteMeta => metaFor(`library/${n}.md`, `---
title: Page ${n}
tags: [expense]
props: ${JSON.stringify(props)}
---
`, 0);
const NOTES = [
  page(1, { status: "Open", price: 10, day: "2026-01-15", who: ["Ada", "Ben"] }),
  page(2, { status: "paid", price: 5, day: "2026-01-20", who: ["Ada"] }),
  page(3, { status: "Open", price: "2.5", day: "2026-04-02" }),
  page(4, { day: "2026-04-03T10:00" }),
];
const draw = (view: Partial<TagView>, notes = NOTES) => chartOf(notes, { name: "C", type: "chart", ...view }, schema, { weekStart: 1 });
const values = (view: Partial<TagView>, notes = NOTES) => {
  const { spots, drawing } = draw(view, notes);
  return spots.map((s, i) => [s.title, ...drawing.series.map((line) => line.values[i])]);
};

describe("a chart of a database", () => {
  it("counts by a choice in the property's order, the empty ones too, and those without one last", () => {
    expect(values({ group_by: "status" })).toEqual([["Open", 2], ["Paid", 1], ["Late", 0], ["No status", 1]]);
    expect(values({ group_by: "status", hide_empty: true }).map(([name]) => name)).toEqual(["Open", "Paid", "No status"]);
  });

  it("adds up a number and leaves out what is none", () => {
    expect(values({ group_by: "status", measure: "sum", value: "price" })).toEqual([["Open", 12.5], ["Paid", 5], ["Late", 0], ["No status", null]]);
    expect(values({ group_by: "status", measure: "average", value: "price" })[0]).toEqual(["Open", 6.25]);
    expect(values({ group_by: "status", measure: "max", value: "price" })[2]).toEqual(["Late", null]);
  });

  it("draws the empty stretches of time between, unless they are hidden", () => {
    expect(values({ group_by: "day" }).map((r) => r[1])).toEqual([2, 0, 0, 2]);
    expect(values({ group_by: "day", interval: "quarter" }).map((r) => r[1])).toEqual([2, 2]);
    expect(values({ group_by: "day", interval: "year" })).toEqual([["2026", 4]]);
    expect(values({ group_by: "day", hide_empty: true }).map((r) => r[1])).toEqual([2, 2]);
    expect(values({ group_by: "day", interval: "week" })).toHaveLength(12);
  });

  it("does not draw a thousand years for one wrong day", () => {
    const { spots, drawing } = draw({ group_by: "day", interval: "day" }, [...NOTES, page(5, { day: "1026-01-01" })]);
    expect(spots.length).toBeLessThanOrEqual(370);
    expect(drawing.note).toContain("Only the latest");
  });

  it("counts a page in each of its several values and says so", () => {
    expect(values({ group_by: "who" })).toEqual([["Ada", 2], ["Ben", 1], ["No who", 2]]);
    expect(draw({ group_by: "who" }).drawing.note).toContain("counts in each");
  });

  it("tells a second property apart, each choice in the colour of its place whatever is filtered", () => {
    const { drawing } = draw({ group_by: "day", color_by: "status" });
    expect(drawing.series.map((s) => [s.name, s.slot, s.values])).toEqual([
      ["Open", 0, [1, 0, 0, 1]],
      ["Paid", 1, [1, 0, 0, 0]],
      ["No status", 5, [0, 0, 0, 1]],
    ]);
    expect(draw({ group_by: "day", color_by: "status" }, NOTES.slice(1, 2)).drawing.series[0]?.slot).toBe(1);
  });

  it("gathers what is too much in one that keeps every page", () => {
    const many = Array.from({ length: 50 }, (_, i) => page(i, { who: [`P${i}`], price: 1 }));
    const pie = draw({ chart: "pie", group_by: "who" }, many);
    expect(pie.spots).toHaveLength(6);
    expect(pie.spots.at(-1)).toMatchObject({ label: "Other", title: "45 others" });
    expect(pie.spots.reduce((n, s) => n + s.notes.length, 0)).toBe(50);
  });

  it("is one number when asked, and says what is missing", () => {
    expect(draw({ chart: "number", measure: "sum", value: "price" }).whole).toBe(17.5);
    expect(draw({ group_by: "gone" }).problem).toBe("Choose what to group the pages by");
    expect(draw({ group_by: "status" }, []).problem).toBe("No pages to draw");
  });

  it("gives its numbers as a table", () => {
    expect(numbersOf(draw({ group_by: "status", measure: "sum", value: "price" }))).toEqual({ columns: ["status", "Sum of price"], rows: [["Open", "12.5"], ["Paid", "5"], ["Late", "0"], ["No status", ""]] });
  });
});
