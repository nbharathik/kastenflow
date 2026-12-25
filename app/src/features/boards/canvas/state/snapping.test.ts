import type { NodeChange } from "@xyflow/react";
import { afterEach, describe, expect, it } from "vitest";

import type { BoardNode } from "../../../../lib/vault/types";
import type { FlowNode } from "../model/flow";
import { Snapping, createGuides, type View } from "./snapping";

const box = (id: string, x: number, y: number, width = 100, height = 60): BoardNode => ({ id, kind: "text", text: id, x, y, width, height });
const move = (id: string, x: number, y: number): NodeChange<FlowNode> => ({ id, type: "position", position: { x, y }, dragging: true });
const guides = createGuides();
let snapping: Snapping | null = null;
afterEach(() => snapping?.end());

function start(nodes: BoardNode[], held: string[], view: Partial<View> = {}, moving = held) {
  snapping = new Snapping({ nodes, hidden: new Set(), held, moving: new Set(moving), view: () => ({ x: -1000, y: -1000, width: 3000, height: 3000, zoom: 1, ...view }) }, guides);
  return snapping;
}
const at = (changes: NodeChange<FlowNode>[]) => changes.map((c) => (c.type === "position" ? [c.position!.x, c.position!.y] : null));

describe("lining up a drag", () => {
  it("moves the whole selection onto an edge near it, and says which", () => {
    const drag = start([box("a", 0, 0), box("b", 200, 300), box("c", 200, 400)], ["b", "c"]);
    expect(at(drag.drag([move("b", 4, 300), move("c", 4, 400)]))).toEqual([[0, 300], [0, 400]]);
    expect(guides.getState().guides).toContainEqual(expect.objectContaining({ axis: "x", at: 0 }));
    drag.end();
    expect(guides.getState().guides).toEqual([]);
  });

  it("counts nearness on screen, and only what is in view", () => {
    const nodes = [box("a", 0, 0), box("b", 200, 300)];
    expect(at(start(nodes, ["b"], { zoom: 2 }).drag([move("b", 4, 300)]))).toEqual([[4, 300]]);
    expect(at(start(nodes, ["b"], { zoom: 0.5 }).drag([move("b", 10, 300)]))).toEqual([[0, 300]]);
    expect(at(start(nodes, ["b"], { y: 200 }).drag([move("b", 4, 300)]))).toEqual([[4, 300]]);
  });

  it("matches the gap beside it, and is off while Alt is down", () => {
    const drag = start([box("a", 0, 0), box("b", 150, 0), box("c", 600, 900)], ["c"]);
    expect(at(drag.drag([move("c", 303, 20)]))[0]![0]).toBe(300);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Alt", altKey: true }));
    expect(at(drag.drag([move("c", 303, 20)]))).toEqual([[303, 20]]);
  });
});

it("lines up only the edge a resize drags", () => {
  const resize = start([box("a", 0, 0, 300), box("b", 0, 200)], ["b"]);
  resize.resize([{ id: "b", type: "dimensions", resizing: true, dimensions: { width: 296, height: 60 } }]);
  expect(resize.placed).toEqual({ x: 0, y: 200, width: 300, height: 60 });
  resize.resize([{ id: "b", type: "dimensions", resizing: true, dimensions: { width: 250, height: 60 } }]);
  expect(resize.placed).toEqual({ x: 0, y: 200, width: 250, height: 60 });
});

it("keeps up with a board of 500 things in view", () => {
  const nodes = Array.from({ length: 500 }, (_, i) => box(`n${i}`, (i % 25) * 117, Math.floor(i / 25) * 83));
  const drag = start(nodes, ["n0"], { width: 9000, height: 9000 });
  const from = performance.now();
  for (let i = 0; i < 100; i++) drag.drag([move("n0", i * 7, i * 5)]);
  // A frame has 16 ms for everything; this is far from a tight bound, as test machines are slow.
  expect((performance.now() - from) / 100).toBeLessThan(8);
});
