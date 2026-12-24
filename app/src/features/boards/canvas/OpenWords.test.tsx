// What is being written on a board is saved with everything else that is open
// (an update, quitting, another vault), without the field being left first, and
// words the file would not take are kept to try again.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { flushOpenPage } from "../../workspace/page/open-page";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { derive } from "../../workspace/store-layout";
import { useWorkspace } from "../../workspace/store";
import { initialLayout } from "../../workspace/tabs";
import { useBoards } from "../store";
import { BoardCanvas } from "./BoardCanvas";
import { rekeyBoard } from "./state/registry";
import { mockReactFlow } from "./test/flow-mocks";
import { forgetTrails } from "./trail";

const MAIN = "library/main.canvas";
const SEED = {
  [MAIN]: JSON.stringify({
    nodes: [
      { id: "g", type: "group", label: "Ideas", x: 0, y: 0, width: 600, height: 400 },
      { id: "s1", type: "text", text: "Inside", x: 40, y: 80, width: 200, height: 100 },
    ],
    edges: [],
    "x-kasten": { title: "Main" },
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
afterEach(() => {
  cleanup();
  rekeyBoard(MAIN);
  vi.restoreAllMocks();
});

/** The board on screen, with the field of `id` open and `typed` in it. */
async function write(id: string, name: string, typed: string) {
  const view = render(<BoardCanvas path={MAIN} />);
  await view.findByLabelText(/^Whiteboard:/);
  await waitFor(() => expect(view.container.querySelectorAll(".react-flow__node")).toHaveLength(2));
  fireEvent.doubleClick(view.container.querySelector(`.react-flow__node[data-id="${id}"]`)!);
  const field = (await screen.findByRole("textbox", { name })) as HTMLInputElement;
  fireEvent.change(field, { target: { value: typed } });
  return field;
}
const node = async (id: string) => (await vault.board(MAIN)).nodes.find((n) => n.id === id);

describe("words being written on a board", () => {
  it("are saved with everything open, and the field stays open", async () => {
    const field = await write("s1", "Sticky text", "Inside, and more");
    let left: unknown = null;
    await act(async () => void (left = await flushOpenPage()));
    expect((await node("s1"))?.text).toBe("Inside, and more");
    expect(left).toEqual([]);
    expect(screen.getByRole("textbox", { name: "Sticky text" })).toBe(field);
    // Written on, and left: the later words are saved as well.
    fireEvent.change(field, { target: { value: "Inside, and more still" } });
    await act(async () => fireEvent.blur(field));
    await waitFor(async () => expect((await node("s1"))?.text).toBe("Inside, and more still"));
  });

  it("give way to what a one-line field had before when Escape is pressed, saved meanwhile or not", async () => {
    const field = await write("g", "Section name", "Ideas for the spr");
    await act(async () => void (await flushOpenPage()));
    expect((await node("g"))?.label).toBe("Ideas for the spr");
    await act(async () => fireEvent.keyDown(field, { key: "Escape" }));
    await waitFor(async () => expect((await node("g"))?.label).toBe("Ideas"));
  });

  it("are kept when the file does not take them, said, and saved when it does again", async () => {
    const field = await write("s1", "Sticky text", "Written while the disk was full");
    const refuse = vi.spyOn(vault, "boardApply").mockRejectedValue(new Error("The disk is full"));
    await act(async () => fireEvent.blur(field));
    await waitFor(() => expect(useWorkspace.getState().toasts.at(-1)?.text).toMatch(/The disk is full.*kept/));
    let left: unknown = null;
    await act(async () => void (left = await flushOpenPage()));
    expect(left).toEqual([{ path: MAIN, title: "Main" }]);
    refuse.mockRestore();
    await act(async () => void (left = await flushOpenPage()));
    expect(left).toEqual([]);
    expect((await node("s1"))?.text).toBe("Written while the disk was full");
  });
});
