// The board's tools: picking them by key and from the bar,
// placing a shape, drawing a stroke and erasing it again.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { derive } from "../../workspace/store-layout";
import { useWorkspace } from "../../workspace/store";
import { initialLayout } from "../../workspace/tabs";
import { useBoards } from "../store";
import { BoardCanvas } from "./BoardCanvas";
import { mockReactFlow } from "./test/flow-mocks";
import { forgetTrails } from "./trail";

const MAIN = "library/main.canvas";
const STROKE = { id: "d1", type: "text", text: "", x: 400, y: 0, width: 120, height: 40 };
const SEED = {
  [MAIN]: JSON.stringify({
    nodes: [{ id: "s1", type: "text", text: "A sticky", x: 0, y: 0, width: 260, height: 120 }, STROKE],
    edges: [],
    "x-kasten": { title: "Main", draw: { d1: { points: "4,20 60,20 116,20", size: 4 } } },
  }),
};

let vault: MemoryVault;

beforeAll(mockReactFlow);
beforeEach(async () => {
  localStorage.clear();
  forgetTrails();
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  await useBoards.getState().load();
});
afterEach(cleanup);

async function open() {
  const view = render(<BoardCanvas path={MAIN} />);
  const board = await view.findByLabelText(/^Whiteboard:/);
  await waitFor(() => expect(view.container.querySelectorAll(".react-flow__node")).toHaveLength(2));
  const pane = view.container.querySelector<HTMLElement>(".react-flow__pane")!;
  /** Where a point on the board is on screen (the board's element sits at 0, 0). */
  const screenOf = (x: number, y: number) => {
    const t = view.container.querySelector<HTMLElement>(".react-flow__viewport")!.style.transform;
    const [, tx, ty, zoom] = /translate\(([-\d.]+)px, ?([-\d.]+)px\) ?scale\(([\d.]+)\)/.exec(t)!.map(Number);
    return { clientX: x * zoom! + tx!, clientY: y * zoom! + ty! };
  };
  return { view, board, pane, screenOf };
}

const nodes = async () => (await vault.board(MAIN)).nodes;

describe("board tools", () => {
  it("picks tools with their keys and the bar, and Esc goes back to selecting", async () => {
    const { board } = await open();
    const bar = screen.getByRole("toolbar", { name: "Tools" });
    await act(async () => fireEvent.keyDown(board, { key: "d" }));
    expect(board.className).toContain("is-tool-draw");
    expect(within(bar).getByRole("button", { name: "More tools" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("group", { name: "Pen" })).toBeTruthy();
    await act(async () => fireEvent.keyDown(board, { key: "Escape" }));
    expect(board.className).toContain("is-tool-select");
    // The pen's own options hold the eraser, and the key X reaches it too.
    expect(within(bar).queryByRole("button", { name: "Eraser" })).toBeNull();
    fireEvent.click(within(bar).getByRole("button", { name: "More tools" }));
    fireEvent.click(within(bar).getByRole("menuitem", { name: /^Pen/ }));
    fireEvent.click(within(screen.getByRole("group", { name: "Pen" })).getByRole("button", { name: "Eraser" }));
    expect(board.className).toContain("is-tool-erase");
    await act(async () => fireEvent.keyDown(board, { key: "Escape" }));
    await act(async () => fireEvent.keyDown(board, { key: "x" }));
    expect(board.className).toContain("is-tool-erase");
    fireEvent.click(within(bar).getByRole("button", { name: "Shapes" }));
    fireEvent.click(within(screen.getByRole("group", { name: "Shapes" })).getByRole("button", { name: "Diamond" }));
    expect(within(bar).getByRole("button", { name: "Shapes" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps the strip to the few tools most boards are made with, each with its name, and the rest under More", async () => {
    await open();
    const bar = screen.getByRole("toolbar", { name: "Tools" });
    expect(within(bar).getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Select", "Card", "Sticky", "Shapes", "Connector", "Section", "More tools"]);
    expect(within(bar).getAllByRole("button").map((b) => b.textContent)).toEqual(["Select", "Card", "Sticky", "Shape", "Connect", "Section", "More"]);
    fireEvent.click(within(bar).getByRole("button", { name: "More tools" }));
    fireEvent.click(within(bar).getByRole("menuitem", { name: /^Hand/ }));
    expect(screen.getByLabelText(/^Whiteboard:/).className).toContain("is-tool-hand");
  });

  it("joins two things with the connector tool, by a drag or by two clicks, and then selects again", async () => {
    const { board, pane, screenOf } = await open();
    const edges = async () => (await vault.board(MAIN)).edges.map((e) => [e.from, e.fromSide, e.to, e.toSide]);
    const at = (x: number, y: number) => ({ button: 0, pointerId: 1, ...screenOf(x, y) });
    await act(async () => fireEvent.keyDown(board, { key: "l" }));
    expect(within(screen.getByRole("toolbar", { name: "Tools" })).getByRole("button", { name: "Connector" }).getAttribute("aria-pressed")).toBe("true");
    // From the middle of the sticky, no dot needed.
    act(() => void fireEvent.pointerDown(pane, at(130, 60)));
    act(() => void fireEvent.pointerMove(pane, at(450, 20)));
    expect(board.querySelector(".kasten-joining .is-target")).toBeTruthy();
    await act(async () => void fireEvent.pointerUp(pane, at(450, 20)));
    await waitFor(async () => expect(await edges()).toEqual([["s1", "right", "d1", "left"]]));
    expect(board.className).toContain("is-tool-select");
    expect(board.querySelector(".kasten-joining")).toBeNull();

    await act(async () => fireEvent.keyDown(board, { key: "z", ctrlKey: true }));
    await waitFor(async () => expect(await edges()).toEqual([]));
    await act(async () => fireEvent.keyDown(board, { key: "l" }));
    for (const [x, y] of [[450, 20], [130, 60]] as const) {
      await act(async () => void fireEvent.pointerDown(pane, at(x, y)));
      await act(async () => void fireEvent.pointerUp(pane, at(x, y)));
    }
    await waitFor(async () => expect(await edges()).toEqual([["d1", "left", "s1", "right"]]));
    expect(useWorkspace.getState().stack).toEqual([]);
  });

  it("makes a joined sticky where a connection is let go of on empty board, undone as one", async () => {
    const { board, pane, screenOf } = await open();
    const at = (x: number, y: number) => ({ button: 0, pointerId: 1, ...screenOf(x, y) });
    await act(async () => fireEvent.keyDown(board, { key: "l" }));
    act(() => void fireEvent.pointerDown(pane, at(130, 60)));
    act(() => void fireEvent.pointerMove(pane, at(130, 500)));
    await act(async () => void fireEvent.pointerUp(pane, at(130, 500)));
    await waitFor(async () => expect((await vault.board(MAIN)).edges).toHaveLength(1));
    const { edges } = await vault.board(MAIN);
    const made = (await nodes()).find((n) => n.id === edges[0]!.to)!;
    expect([made.x + made.width / 2, made.y + made.height / 2].map(Math.round)).toEqual([130, 500]);
    await act(async () => fireEvent.keyDown(board, { key: "z", ctrlKey: true }));
    await waitFor(async () => expect(await nodes()).toHaveLength(2));
    // Escape gives a started one up.
    await act(async () => fireEvent.keyDown(board, { key: "l" }));
    act(() => void fireEvent.pointerDown(pane, at(130, 60)));
    act(() => void fireEvent.pointerUp(pane, at(130, 60)));
    expect(board.querySelector(".kasten-joining")).toBeTruthy();
    await act(async () => fireEvent.keyDown(board, { key: "Escape" }));
    expect(board.querySelector(".kasten-joining")).toBeNull();
    expect((await vault.board(MAIN)).edges).toHaveLength(0);
  });

  it("clears the selection when a drawing tool is picked", async () => {
    const { view, board } = await open();
    await act(async () => fireEvent.keyDown(board, { key: "a", ctrlKey: true }));
    await waitFor(() => expect(view.container.querySelectorAll(".react-flow__node.selected")).toHaveLength(2));
    await act(async () => fireEvent.keyDown(board, { key: "h" }));
    expect(view.container.querySelectorAll(".react-flow__node.selected")).toHaveLength(2);
    await act(async () => fireEvent.keyDown(board, { key: "d" }));
    expect(view.container.querySelectorAll(".react-flow__node.selected")).toHaveLength(0);
  });

  it("places a shape where the board is clicked, then selects again", async () => {
    const { board, pane, screenOf } = await open();
    await act(async () => fireEvent.keyDown(board, { key: "o" }));
    const at = screenOf(200, 400);
    await act(async () => {
      fireEvent.pointerDown(pane, { button: 0, pointerId: 1, ...at });
      fireEvent.pointerUp(pane, { button: 0, pointerId: 1, ...at });
    });
    await waitFor(async () => expect((await nodes()).some((n) => n.shape === "ellipse")).toBe(true));
    const shape = (await nodes()).find((n) => n.shape === "ellipse")!;
    expect(Math.round(shape.x + shape.width / 2)).toBe(200);
    expect(Math.round(shape.y + shape.height / 2)).toBe(400);
    expect(board.className).toContain("is-tool-select");
  });

  it("draws a stroke with the pen, and erases what the eraser crosses", async () => {
    const { board, pane, screenOf } = await open();
    await act(async () => fireEvent.keyDown(board, { key: "d" }));
    await act(async () => {
      fireEvent.pointerDown(pane, { button: 0, pointerId: 1, ...screenOf(0, 300) });
      for (let i = 1; i <= 10; i++) fireEvent.pointerMove(pane, { pointerId: 1, buttons: 1, ...screenOf(i * 20, 300 + (i % 2) * 30) });
      fireEvent.pointerUp(pane, { pointerId: 1, ...screenOf(200, 300) });
    });
    await waitFor(async () => expect((await nodes()).filter((n) => n.draw)).toHaveLength(2));
    const drawn = (await nodes()).find((n) => n.draw && n.id !== "d1")!;
    expect(drawn.draw!.size).toBe(4);
    expect(drawn.draw!.points.split(" ").length).toBeGreaterThan(5);

    // The eraser crosses the seeded stroke from top to bottom, and only it.
    await act(async () => fireEvent.keyDown(board, { key: "x" }));
    await act(async () => {
      fireEvent.pointerDown(pane, { button: 0, pointerId: 2, ...screenOf(460, -20) });
      for (let y = -10; y <= 60; y += 10) fireEvent.pointerMove(pane, { pointerId: 2, buttons: 1, ...screenOf(460, y) });
      fireEvent.pointerUp(pane, { pointerId: 2, ...screenOf(460, 60) });
    });
    await waitFor(async () => expect((await nodes()).some((n) => n.id === "d1")).toBe(false));
    expect((await nodes()).map((n) => n.id)).toContain("s1");

    // Undo brings it back as it was.
    await act(async () => fireEvent.keyDown(board, { key: "z", ctrlKey: true }));
    await waitFor(async () => expect((await nodes()).find((n) => n.id === "d1")?.draw?.points).toBe("4,20 60,20 116,20"));
  });

  it("ends a stroke whose release never came, keeping what was drawn", async () => {
    const { board, pane, screenOf } = await open();
    await act(async () => fireEvent.keyDown(board, { key: "d" }));
    await act(async () => {
      fireEvent.pointerDown(pane, { button: 0, pointerId: 3, ...screenOf(0, 500) });
      for (let i = 1; i <= 6; i++) fireEvent.pointerMove(pane, { pointerId: 3, buttons: 1, ...screenOf(i * 20, 500) });
      // The button went up where the board never heard of it.
      fireEvent.pointerMove(pane, { pointerId: 3, buttons: 0, ...screenOf(400, 700) });
      fireEvent.pointerMove(pane, { pointerId: 3, buttons: 0, ...screenOf(500, 800) });
    });
    await waitFor(async () => expect((await nodes()).filter((n) => n.draw)).toHaveLength(2));
    const drawn = (await nodes()).find((n) => n.draw && n.id !== "d1")!;
    expect(drawn.width).toBeLessThan(200);
    expect(board.querySelector(".kasten-sketch path, .kasten-sketch polyline")).toBeNull();
  });
});
