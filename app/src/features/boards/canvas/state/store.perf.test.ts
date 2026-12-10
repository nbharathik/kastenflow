// A board of 500 nodes sends a change for every node at once (the first
// measure, a select all, a dragged section's contents). The work must grow
// with the nodes, not with their square: the test counts the searches of the
// node list (`find`, `findIndex`, `includes`), of which a change must not
// make one each.

import type { NodeChange } from "@xyflow/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { BoardNode } from "../../../../lib/vault/types";
import type { FlowNode } from "../model/flow";
import { createBoardStore, nodesChanged, startDrag, type BoardStore } from "./store";

const N = 500;

function board(): BoardStore {
  const nodes: BoardNode[] = [{ id: "sec", kind: "group", label: "All", x: -10, y: -10, width: 100000, height: 100000 }];
  for (let i = 0; i < N - 1; i++) nodes.push({ id: `n${i}`, kind: "text", text: `n${i}`, x: (i % 25) * 300, y: Math.floor(i / 25) * 200, width: 260, height: 120 });
  return createBoardStore({ path: "b.canvas", title: "b", nodes, edges: [] });
}

const ids = (store: BoardStore) => store.getState().nodes.map((n) => n.id);

/** Runs `work` and says how many times a list was searched in it. */
function searches(work: () => void): number {
  const spies = (["find", "findIndex", "includes"] as const).map((name) => vi.spyOn(Array.prototype, name));
  try {
    work();
    return spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0);
  } finally {
    for (const spy of spies) spy.mockRestore();
  }
}

afterEach(() => vi.restoreAllMocks());

describe("a board of 500 nodes", () => {
  it("measures every node at once without searching the list for each one", () => {
    const store = board();
    const changes: NodeChange<FlowNode>[] = ids(store).map((id) => ({ id, type: "dimensions", dimensions: { width: 300, height: 140 } }));
    expect(searches(() => nodesChanged(store, changes, null))).toBeLessThan(20);
    expect(store.getState().nodes.every((n) => n.width === 300 && n.height === 140)).toBe(true);
  });

  it("selects every node at once, lifting all but the section", () => {
    const store = board();
    const changes: NodeChange<FlowNode>[] = ids(store).map((id) => ({ id, type: "select", selected: true }));
    expect(searches(() => nodesChanged(store, changes, null))).toBeLessThan(20);
    const nodes = store.getState().nodes;
    expect(nodes.every((n) => n.selected)).toBe(true);
    expect(nodes.filter((n) => n.zIndex === 3)).toHaveLength(N - 1);
    expect(store.getState().multi).toBe(true);
  });

  it("starts a drag of a section and carries what it holds each frame without a search per node", () => {
    const store = board();
    let drag!: ReturnType<typeof startDrag>;
    expect(searches(() => (drag = startDrag(store, ["sec"])))).toBeLessThan(20);
    expect(drag.carried).toHaveLength(N - 1);
    expect(searches(() => nodesChanged(store, [{ id: "sec", type: "position", position: { x: 50, y: 70 }, dragging: true }], drag))).toBeLessThan(20);
    const moved = store.getState().nodes.find((n) => n.id === "n0")!;
    expect(moved.position).toEqual({ x: 60, y: 80 });
  });
});
