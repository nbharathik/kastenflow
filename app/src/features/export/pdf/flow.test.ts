import { describe, expect, it } from "vitest";

import { Flow, place, placed, slices } from "./flow";

const lines = (flow: Flow<string>, from: number, count: number, options = {}) => {
  for (let i = 0; i < count; i++) flow.add(from + i * 20, from + i * 20 + 18, [`${from}:${i}`], options);
};

describe("sheets", () => {
  it("cuts between lines and never through one", () => {
    const flow = new Flow<string>();
    lines(flow, 0, 12);
    flow.settle();
    place(flow, 100);
    expect(flow.pieces.map((p) => Math.floor(p.y / 100))).toEqual([0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2]);
    expect(flow.pieces[5]!.y).toBe(100);
  });

  it("keeps a heading with what follows it", () => {
    const flow = new Flow<string>();
    lines(flow, 0, 3);
    flow.add(62, 80, ["heading"], { keep: true });
    flow.add(90, 108, ["text"]);
    flow.settle();
    place(flow, 100);
    expect(flow.pieces[3]!.y).toBe(100);
    expect(flow.pieces[4]!.y).toBe(128);
  });

  it("leaves no single line of a paragraph behind", () => {
    const flow = new Flow<string>();
    lines(flow, 0, 4);
    lines(flow, 80, 4, { block: 7 });
    flow.settle();
    place(flow, 100);
    expect(flow.pieces[4]!.y).toBe(100);
  });

  it("repeats a table's head", () => {
    const flow = new Flow<string>();
    const table = { head: null };
    flow.add(0, 20, ["head"], { table, head: true, keep: true });
    for (let i = 1; i < 8; i++) flow.add(i * 20, i * 20 + 20, [`row ${i}`], { table });
    flow.settle();
    const { repeats } = place(flow, 100);
    expect(repeats).toHaveLength(1);
    expect(repeats[0]).toMatchObject({ y: 100, head: { items: ["head"] } });
    expect(flow.pieces[5]!.y).toBe(120);
  });

  it("cuts columns each for itself, and goes on below the longer", () => {
    const flow = new Flow<string>();
    const [left, right] = [new Flow<string>(), new Flow<string>()];
    lines(left, 0, 7);
    lines(right, 7, 2);
    flow.add(0, 138, [], { parts: [left, right] });
    flow.add(150, 168, ["after"]);
    flow.settle();
    place(flow, 100);
    expect(left.pieces.map((p) => p.y)).toEqual([0, 20, 40, 60, 80, 100, 120]);
    expect(right.pieces.map((p) => p.y)).toEqual([0, 20]);
    expect(flow.pieces[1]!.y).toBe(150);
  });

  it("makes what is higher than a sheet fit one", () => {
    const flow = new Flow<string>();
    lines(flow, 0, 1);
    flow.add(30, 280, ["picture"]);
    flow.add(290, 308, ["after"]);
    flow.settle();
    place(flow, 100);
    expect(flow.pieces[1]).toMatchObject({ y: 100, scale: 0.4 });
    expect(flow.pieces[2]!.y).toBe(200);
  });

  it("continues a ground on the next sheet, down to its last line", () => {
    const flow = new Flow<string>();
    lines(flow, 10, 6);
    flow.frame(0, 140, "ground");
    flow.settle();
    place(flow, 100);
    expect(slices(flow, flow.frames[0]!, 100)).toEqual([
      { sheet: 0, top: 0, bottom: 88, first: true, last: false },
      { sheet: 1, top: 100, bottom: 150, first: false, last: true },
    ]);
    expect(placed(flow, 112)).toBe(122);
  });

  it("gives a rule its own place", () => {
    const flow = new Flow<string>();
    lines(flow, 0, 1);
    flow.frame(30, 31, "rule");
    flow.settle();
    expect(flow.pieces).toHaveLength(2);
  });
});
