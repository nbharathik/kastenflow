// What a narrow bar shows: actions go from the end, a path from its middle.

import { expect, it } from "vitest";

import { fitCount, fitPath } from "./fit";

it("counts the actions that fit, gaps too", () => {
  expect(fitCount([28, 28, 28], 88, 2)).toBe(3);
  expect(fitCount([28, 28, 28], 87, 2)).toBe(2);
  expect(fitCount([80, 28], 40, 2)).toBe(0);
});

it("shortens a path from its middle, keeps the first and the last, and at worst only the last", () => {
  const path = [100, 80, 80, 80, 120];
  expect(fitPath(path, 460, 30)).toEqual([0, 0]);
  expect(fitPath(path, 420, 30)).toEqual([1, 2]);
  expect(fitPath(path, 250, 30)).toEqual([1, 4]);
  expect(fitPath(path, 200, 30)).toEqual([0, 4]);
  expect(fitPath([300], 100, 30)).toEqual([0, 0]);
  // The last is not in sight: the first stays, however little room there is.
  expect(fitPath([100, 80, 0], 90, 30)).toEqual([1, 2]);
  expect(fitPath([100, 0], 90, 30)).toEqual([0, 0]);
});
