import { describe, expect, it } from "vitest";

import { daySpan } from "../../../lib/day-words";
import type { NoteMeta } from "../../../lib/vault/types";
import { drawingOfGroups, fitsPie, scaleOf, share } from "./chart";
import { groupsOf, measure, type GroupHow, type Item } from "./groups";

const TODAY = "2026-12-16";
const page = (title: string, props: Record<string, unknown> = {}, tags: string[] = [], project: string | null = null) => ({ path: `${title}.md`, title, kind: "page", project, tags, props }) as unknown as NoteMeta;
const item = (day: string | null, note = page("a")): Item => ({ note, day });
const how = (more: Partial<GroupHow>): GroupHow => ({ by: "day", take: "count", property: null, span: daySpan("this-week", TODAY, 1), today: TODAY, weekStart: 1, ...more });
const values = (items: Item[], h: GroupHow) => groupsOf(items, h, items.map((i) => i.note)).groups.map((g) => [g.key, g.value]);

describe("groups by time", () => {
  it("show every day of the span, with 0 for those without anything", () => {
    const found = groupsOf([item("2026-12-14"), item("2026-12-16"), item("2026-12-16"), item(null)], how({}), []);
    expect(found.groups.map((g) => g.value)).toEqual([1, 0, 2, 0, 0, 0, 0]);
    expect(found.groups[0]!.key).toBe("2026-12-14");
    expect(found.note).toBe("1 without a day");
  });

  it("go from the first to the last when the question has no span", () => {
    expect(values([item("2026-10-31"), item("2027-01-01")], how({ by: "month", span: null }))).toEqual([["2026-10-01", 1], ["2026-11-01", 0], ["2026-12-01", 0], ["2027-01-01", 1]]);
    expect(values([item("2026-12-06"), item("2026-12-20")], how({ by: "week", span: null }))).toEqual([["2026-11-30", 1], ["2026-12-07", 0], ["2026-12-14", 1]]);
  });

  it("are not a thousand years of days for one day written wrong", () => {
    const found = groupsOf([item("1026-12-16"), item(TODAY)], how({ span: null }), []);
    expect(found.groups.length).toBeLessThan(400);
    expect(found.groups.at(-1)).toMatchObject({ key: TODAY, value: 1 });
  });
});

describe("groups by name", () => {
  it("go by a property, the largest first, and those without one last", () => {
    const items = [item(null, page("a", { Area: "Home" })), item(null, page("b", { Area: "work" })), item(null, page("c", { Area: "Work" })), item(null, page("d"))];
    expect(groupsOf(items, how({ by: "area" }), items.map((i) => i.note)).groups.map((g) => [g.label, g.value])).toEqual([["work", 2], ["Home", 1], ["No area", 1]]);
  });

  it("gather the small ones in Other", () => {
    const items = Array.from({ length: 30 }, (_, i) => item(null, page(`p${i}`, {}, [`t${i}`])));
    const { groups } = groupsOf(items, how({ by: "tag" }), []);
    expect(groups).toHaveLength(12);
    expect(groups.at(-1)).toMatchObject({ label: "Other", value: 19 });
  });
});

it("adds up a page's number once, however many of its to-dos fit", () => {
  const note = page("a", { cost: "€ 1,250.50" });
  expect(measure([item(null, note), item(null, note), item(null, page("b", { Cost: 0.1 }))], "sum", "COST")).toBe(1250.6);
  expect(measure([], "average", "cost")).toBeNull();
});

describe("a chart's numbers", () => {
  it("has round steps, from nothing for bars", () => {
    expect(scaleOf([12, 18, 9], true).ticks).toEqual([0, 5, 10, 15, 20]);
    expect(scaleOf([1, 1], true).ticks).toEqual([0, 1]);
    expect(scaleOf([0, 0], true)).toMatchObject({ min: 0, max: 1 });
    expect(scaleOf([-5, 5], true)).toMatchObject({ min: -5, max: 5 });
    expect(scaleOf([100, 104], false).min).toBeGreaterThan(90);
    for (const values of [[0.001, 0.003], [1e9], [-3], []]) expect(scaleOf(values, true).max).toBeGreaterThan(scaleOf(values, true).min);
  });

  it("is a pie only for a few parts of one whole", () => {
    const pie = (numbers: (number | null)[]) => fitsPie(drawingOfGroups({ groups: numbers.map((value, i) => ({ key: `${i}`, label: "", title: "", value })), time: false, note: null }, "n"));
    expect(pie([1, 2, null])).toBe(true);
    expect(pie([1, -2])).toBe(false);
    expect(pie([0, 0])).toBe(false);
    expect(pie([1, 1, 1, 1, 1, 1, 1])).toBe(false);
    expect([share(1, 3), share(1, 1000)]).toEqual(["33%", "<1%"]);
  });
});
