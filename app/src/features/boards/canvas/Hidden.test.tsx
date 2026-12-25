// A whiteboard whose tab is hidden for a while and shown again: its undo, its
// view and what changed on it meanwhile.

import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { derive } from "../../workspace/store-layout";
import { useWorkspace } from "../../workspace/store";
import { initialLayout } from "../../workspace/tabs";
import { useBoards } from "../store";
import { BoardCanvas } from "./BoardCanvas";
import { heldBoards } from "./state/registry";
import { mockReactFlow } from "./test/flow-mocks";
import { forgetTrails, viewOf } from "./trail";

const MAIN = "library/main.canvas";
const sticky = (id: string, x: number) => ({ id, type: "text", text: `Sticky ${id}`, x, y: 0, width: 260, height: 120 });
const SEED = { [MAIN]: JSON.stringify({ nodes: [sticky("s1", 0), sticky("s2", 400)], edges: [], "x-kasten": { title: "Main" } }) };

let vault: MemoryVault;

beforeAll(mockReactFlow);
beforeEach(async () => {
  localStorage.clear();
  forgetTrails();
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  await useBoards.getState().load();
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

async function open(ids = ["s1", "s2"]) {
  const tab = (shown: boolean) => (
    <Activity mode={shown ? "visible" : "hidden"}>
      <BoardCanvas path={MAIN} />
    </Activity>
  );
  const view = render(tab(true));
  const board = await view.findByLabelText(/^Whiteboard:/);
  const nodes = () => [...view.container.querySelectorAll<HTMLElement>(".react-flow__node")].map((n) => n.dataset.id);
  await waitFor(() => expect(nodes()).toEqual(ids));
  const transform = () => view.container.querySelector<HTMLElement>(".react-flow__viewport")!.style.transform;
  return { view, board, nodes, transform, show: () => act(async () => view.rerender(tab(true))), hide: () => act(async () => view.rerender(tab(false))) };
}

describe("a whiteboard whose tab was hidden", () => {
  it("still has its undo however long that was, and what changed on it meanwhile", async () => {
    const { view, board, nodes, show, hide } = await open();
    fireEvent.click(view.container.querySelector('.react-flow__node[data-id="s2"]')!, { shiftKey: true });
    await waitFor(() => expect(view.container.querySelector('.react-flow__node[data-id="s2"]')!.classList.contains("selected")).toBe(true));
    fireEvent.keyDown(board, { key: "Delete" });
    await waitFor(() => expect(nodes()).toEqual(["s1"]));

    await hide();
    await vault.boardApply(MAIN, [{ kind: "sticky", text: "From elsewhere", x: 0, y: 400 }]);
    await show();
    await waitFor(() => expect(nodes()).toHaveLength(2));
    fireEvent.keyDown(board, { key: "z", ctrlKey: true });
    await waitFor(() => expect(nodes()).toContain("s2"));
    expect(nodes()).toHaveLength(3);
  });

  it("is where it was left, not fitted again or back where it opened", async () => {
    const { view, transform, show, hide } = await open();
    const opened = transform();
    for (let times = 0; times < 2; times += 1) {
      fireEvent.click(view.getByRole("button", { name: "Zoom out" }));
      await waitFor(() => expect(transform()).not.toBe(opened));
      // The fly to the new zoom ends.
      await waitFor(() => expect(view.getByRole("button", { name: times === 0 ? "Zoom 83%" : "Zoom 69%" })).toBeTruthy());
      const left = transform();
      await hide();
      await show();
      await waitFor(() => expect(view.container.querySelectorAll(".react-flow__node")).toHaveLength(2));
      expect(transform()).toBe(left);
    }
  });

  it("ends a talk as it is hidden, and is back at the view from before it", async () => {
    vault = new MemoryVault({ [MAIN]: JSON.stringify({ nodes: [{ id: "g", type: "group", label: "Why", x: 900, y: 500, width: 600, height: 400 }, sticky("s1", 0)], edges: [], "x-kasten": { title: "Main" } }) });
    useWorkspace.setState({ client: vault, notes: await vault.list() });
    const { view, board, transform, show, hide } = await open(["g", "s1"]);
    const before = transform();
    fireEvent.keyDown(board, { key: "p" });
    await waitFor(() => expect(transform()).not.toBe(before));
    await hide();
    await show();
    await waitFor(() => expect(view.container.querySelectorAll(".react-flow__node")).toHaveLength(2));
    expect(board.className).not.toContain("is-presenting");
    expect(transform()).toBe(before);
    expect(viewOf(MAIN)).toEqual(expect.objectContaining({ zoom: Number(/scale\((.+)\)/.exec(before)![1]) }));
  });

  it("keeps the board, and with it the undo, after the tab is closed", async () => {
    const { view, board, nodes, hide } = await open();
    await act(async () => fireEvent.keyDown(board, { key: "a", ctrlKey: true }));
    await act(async () => fireEvent.keyDown(board, { key: "Delete" }));
    await waitFor(() => expect(nodes()).toHaveLength(0));
    await hide();
    await act(async () => view.unmount());
    expect(heldBoards()).toBe(1);
    const again = render(<BoardCanvas path={MAIN} />);
    const back = await again.findByLabelText(/^Whiteboard:/);
    await act(async () => fireEvent.keyDown(back, { key: "z", ctrlKey: true }));
    await waitFor(() => expect(again.container.querySelectorAll(".react-flow__node")).toHaveLength(2));
  });
});
