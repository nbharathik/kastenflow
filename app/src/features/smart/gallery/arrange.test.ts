// The gallery's search, its groups, and the way of the arrows through the grid.

import { describe, expect, it } from "vitest";

import { findItems, groupItems, stepFrom } from "./arrange";

const item = (name: string, group: string, words = "", summary = "") => ({ name, group, words, summary });
const ITEMS = [item("Reading", "Yours"), item("Dashboard", "Show", "chart counts"), item("Clock", "Time"), item("Habit tracker", "Track", "", "Tick a habit each day"), item("Goal progress", "Track", "tracker target")];
const names = (list: { name: string }[]) => list.map((i) => i.name);

describe("the gallery's search", () => {
  it("lists everything in its order without words", () => expect(names(findItems(ITEMS, "  "))).toEqual(names(ITEMS)));
  it("puts a name before a word that only finds it", () => expect(names(findItems(ITEMS, "track"))).toEqual(["Habit tracker", "Goal progress"]));
  it("wants every word to be found", () => {
    expect(names(findItems(ITEMS, "habit day"))).toEqual(["Habit tracker"]);
    expect(findItems(ITEMS, "habit chart")).toEqual([]);
  });
});

it("lists Track, Plan and Show first, then other groups, and the person's own last", () => {
  expect(groupItems(ITEMS).map((g) => g.name)).toEqual(["Track", "Show", "Time", "Yours"]);
});

describe("the arrows", () => {
  // Rows of three: 0 1 2 / 3 4 | 5 | 6 7 8
  const go = (at: number, step: Parameters<typeof stepFrom>[3]) => stepFrom([5, 1, 3], 3, at, step);
  it("run on through the rows sideways and hold at the ends", () => {
    expect([go(2, "right"), go(3, "left"), go(0, "left"), go(8, "right")]).toEqual([3, 2, 0, 8]);
  });
  it("keep the column up and down as far as the row reaches, across groups", () => {
    expect([go(1, "down"), go(2, "down"), go(4, "down"), go(5, "down"), go(8, "up"), go(5, "up")]).toEqual([4, 4, 5, 6, 5, 3]);
    expect([go(1, "up"), go(7, "down")]).toEqual([1, 7]);
  });
  it("have nowhere to go in an empty grid", () => expect(stepFrom([], 3, 0, "down")).toBe(-1));
});
