import { expect, test } from "vitest";

import { rowsOf, stepTo } from "./steps";

const grid = rowsOf([["a", "b", "c", "d"], ["e"], ["f", "g", "h"]], 3);

test("each group begins a row of its own", () => {
  expect(grid).toEqual([["a", "b", "c"], ["d"], ["e"], ["f", "g", "h"]]);
});

test("in a grid the arrows go on through the groups, and stop at the ends", () => {
  expect(stepTo(grid, "c", "ArrowRight", false)).toBe("d");
  expect(stepTo(grid, "c", "ArrowDown", false)).toBe("d");
  expect(stepTo(grid, "e", "ArrowDown", false)).toBe("f");
  expect(stepTo(grid, "h", "PageUp", false)).toBe("c");
  expect(stepTo(grid, "b", "ArrowUp", false)).toBeNull();
  expect(stepTo(grid, "a", "End", false)).toBe("h");
  expect(stepTo(grid, "a", "x", false)).toBeNull();
});

test("on a board they go along a column, and across past the empty ones", () => {
  const board = [["a", "b", "c"], [], ["d"]];
  expect(stepTo(board, "c", "ArrowRight", true)).toBe("d");
  expect(stepTo(board, "d", "ArrowLeft", true)).toBe("a");
  expect(stepTo(board, "c", "ArrowDown", true)).toBeNull();
  expect(stepTo(board, "a", "End", true)).toBe("c");
});
