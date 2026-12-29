import { expect, it } from "vitest";

import { boardChangeWords } from "./board-words";
import { blockRuns, blocksIn } from "./page-blocks";

it("keeps fences, tables and paragraphs whole, and list lines apart", () => {
  expect(blocksIn("# Plan\nOne\ntwo\n\n- a\n- b\n\n```js\nx\n\n- y\n```\n| a |\n| - |\n")).toEqual(["# Plan", "One\ntwo", "- a", "- b", "```js\nx\n\n- y\n```", "| a |\n| - |"]);
});

it("shows a change with the block on each side, and counts what is far from it", () => {
  const before = "A\n\nB\n\nC\n\nD\n\nE\n";
  expect(blockRuns(before, "A\n\nB\n\nC\n\nX\n\nE\n")).toEqual([
    { kind: "same", markdown: "", blocks: 2 },
    { kind: "same", markdown: "C", blocks: 1 },
    { kind: "del", markdown: "D", blocks: 1 },
    { kind: "add", markdown: "X", blocks: 1 },
    { kind: "same", markdown: "E", blocks: 1 },
  ]);
  expect(blockRuns("- a\n", "- a\n- b\n- c\n").at(-1)).toEqual({ kind: "add", markdown: "- b\n- c", blocks: 2 });
});

it("tells a whiteboard's change in words", () => {
  const board = (nodes: object[], edges: object[] = []) => JSON.stringify({ nodes, edges });
  const a = { id: "a", type: "file", file: "library/Trip.md", x: 0, y: 0 };
  const b = { id: "b", type: "text", text: "Pack", x: 0, y: 0 };
  expect(boardChangeWords(board([a, b]), board([{ ...a, x: 40 }, { id: "c", type: "text", text: "Buy a map" }], [{ id: "e" }]))).toEqual(["Added “Buy a map”.", "Removed “Pack”.", "Moved or resized 1 item.", "Connected 1 pair."]);
  expect(boardChangeWords("{", board([]))).toBeNull();
});
