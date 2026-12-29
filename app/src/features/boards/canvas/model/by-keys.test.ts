import { describe, expect, it } from "vitest";

import type { BoardNode } from "../../../../lib/vault/types";
import { keyRect, nearest, nearestTo, nextSpot, readingOrder, type Direction } from "./by-keys";
import { describeNode } from "./describe";

const sticky = (id: string, x: number, y: number, more: Partial<BoardNode> = {}): BoardNode => ({ id, kind: "text", text: id, x, y, width: 260, height: 120, ...more });
const section = (id: string, x: number, y: number, width: number, height: number): BoardNode => ({ id, kind: "group", label: id, x, y, width, height });

const grid = [0, 1, 2].flatMap((row) => [0, 1, 2].map((col) => sticky(`${row}${col}`, col * 300, row * 160)));
const from = (nodes: readonly BoardNode[], id: string, dir: Direction) => nearest(nodes, keyRect(nodes.find((n) => n.id === id)!), dir, new Set([id]))?.id ?? null;

describe("where the arrows go", () => {
  it("goes to the neighbour in a grid, and nowhere past its edge", () => {
    expect([from(grid, "11", "left"), from(grid, "11", "right"), from(grid, "11", "up"), from(grid, "11", "down")]).toEqual(["10", "12", "01", "21"]);
    expect([from(grid, "00", "left"), from(grid, "00", "up"), from(grid, "22", "right"), from(grid, "22", "down")]).toEqual([null, null, null, null]);
  });

  it("prefers what lies ahead over what is nearer to the side", () => {
    const nodes = [sticky("a", 0, 0), sticky("ahead", 700, 10), sticky("aside", 280, 320)];
    expect(from(nodes, "a", "right")).toBe("ahead");
    expect(from(nodes, "a", "down")).toBe("aside");
  });

  it("goes into a section by its label and out of it again", () => {
    const nodes = [section("Plan", 0, 200, 800, 400), sticky("in", 40, 280), sticky("above", 0, 0)];
    expect(from(nodes, "above", "down")).toBe("Plan");
    expect(from(nodes, "Plan", "down")).toBe("in");
    expect(from(nodes, "in", "up")).toBe("Plan");
    expect(from(nodes, "Plan", "up")).toBe("above");
  });

  it("begins with what is nearest to the middle of the view", () => {
    expect(nearestTo(grid, { x: 450, y: 200 })?.id).toBe("11");
    expect(nearestTo([], { x: 0, y: 0 })).toBeNull();
  });
});

describe("the order Tab reads a board in", () => {
  it("reads rows from left to right, and a section before what is in it", () => {
    const nodes = [sticky("late", 0, 900), sticky("b", 300, 12), section("Plan", 0, 300, 900, 400), sticky("in2", 340, 390), sticky("a", 0, 20), sticky("in1", 40, 380)];
    expect(readingOrder(nodes).map((n) => n.id)).toEqual(["a", "b", "Plan", "in1", "in2", "late"]);
  });
});

describe("where the next sticky goes", () => {
  it("makes rows of five, and never lands on something", () => {
    const nodes = [sticky("0", 0, 0)];
    for (let i = 1; i < 12; i++) nodes.push(sticky(String(i), 0, 0, nextSpot(nodes, nodes[i - 1]!)));
    expect(nodes.map((n) => [n.x / 284, n.y / 144])).toEqual([...Array(12).keys()].map((i) => [i % 5, Math.floor(i / 5)]));
    const taken = [sticky("a", 0, 0), sticky("right", 290, 0), sticky("under", 0, 150)];
    expect(nextSpot(taken, taken[0]!)).toEqual({ x: 0, y: 294 });
  });
});

describe("a thing in words", () => {
  it("says the kind, the words, the colour, the section and the connections", () => {
    const nodes = [section("Plan", -40, -80, 900, 400), sticky("one", 0, 0, { color: "3" }), sticky("two", 300, 0)];
    const edges = [{ id: "e", from: "one", to: "two" }];
    expect(describeNode(nodes[1]!, nodes, edges)).toBe("Sticky: one, yellow, in the section Plan, 1 connection, to “two”");
    expect(describeNode(nodes[2]!, nodes, edges)).toBe("Sticky: two, in the section Plan, 1 connection, from “one”");
    expect(describeNode(nodes[0]!, nodes, edges)).toBe("Section: Plan, 2 things in it");
    expect(describeNode(sticky("x", 0, 0, { text: "" }), [], [])).toBe("Sticky, empty");
  });
});
