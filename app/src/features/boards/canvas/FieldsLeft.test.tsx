// Writing on a board that somebody else changes meanwhile: a field left as it
// was opened does not put the old words back over theirs, and words typed on a
// thing they deleted are not lost with it.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { BoardChange } from "../../../lib/vault/types";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { derive } from "../../workspace/store-layout";
import { useWorkspace } from "../../workspace/store";
import { initialLayout } from "../../workspace/tabs";
import { boardFilesChanged } from "../events";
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
});

/** The board on screen, with the field of `id` open. */
async function open(id: string, name: string) {
  const view = render(<BoardCanvas path={MAIN} />);
  await view.findByLabelText(/^Whiteboard:/);
  await waitFor(() => expect(view.container.querySelectorAll(".react-flow__node")).toHaveLength(2));
  fireEvent.doubleClick(view.container.querySelector(`.react-flow__node[data-id="${id}"]`)!);
  return (await screen.findByRole("textbox", { name })) as HTMLInputElement;
}

/** Somebody else changes the board, and the window hears of it. */
async function somebody(...changes: BoardChange[]) {
  await act(async () => {
    await vault.boardApply(MAIN, changes);
    boardFilesChanged([MAIN]);
    await new Promise((r) => setTimeout(r, 0));
  });
}
const nodes = async () => (await vault.board(MAIN)).nodes;

describe("a field open while somebody else changes the board", () => {
  it.each([
    ["s1", "Sticky text", "text"],
    ["g", "Section name", "label"],
  ] as const)("leaves their words when nothing was typed: %s", async (id, name, key) => {
    const field = await open(id, name);
    await somebody({ kind: "text", id, text: "Theirs" });
    await act(async () => fireEvent.blur(field));
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    expect((await nodes()).find((n) => n.id === id)?.[key]).toBe("Theirs");
  });

  it("keeps the words typed on a thing they deleted, on a new sticky in its place", async () => {
    const field = await open("s1", "Sticky text");
    fireEvent.change(field, { target: { value: "Inside, and half a sen" } });
    await somebody({ kind: "remove", ids: ["s1"] });
    await waitFor(async () => expect((await nodes()).find((n) => n.kind === "text")).toMatchObject({ text: "Inside, and half a sen", x: 40, y: 80 }));
    expect(useWorkspace.getState().toasts.at(-1)?.text).toBe("What you were writing on was deleted. Your words are on a new sticky");
    // The writing goes on there.
    expect(await screen.findByRole("textbox", { name: "Sticky text" })).toHaveProperty("value", "Inside, and half a sen");
  });

  it("makes no sticky when nothing was typed on it", async () => {
    await open("s1", "Sticky text");
    await somebody({ kind: "remove", ids: ["s1"] });
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    expect((await nodes()).map((n) => n.id)).toEqual(["g"]);
    expect(useWorkspace.getState().toasts).toEqual([]);
  });
});
