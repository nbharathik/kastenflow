// What is being written on a board is saved with everything else that is open
// (an update, quitting, another vault), without the field being left first, and
// words the file would not take are kept to try again.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../../lib/store";
import { hasUnsavedEdits } from "../../backup/look";
import { flushOpenPage } from "../../workspace/page/open-page";
import { unsavedFor } from "../../workspace/page/unsaved";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { derive } from "../../workspace/store-layout";
import { useWorkspace } from "../../workspace/store";
import { initialLayout } from "../../workspace/tabs";
import { renameBoard } from "../actions";
import { useBoards } from "../store";
import { BoardCanvas } from "./BoardCanvas";
import { leaseBoard, rekeyBoard } from "./state/registry";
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

  /** The sticky's words, refused by a full disk; answers how to make the disk well again. */
  async function refused(typed: string) {
    const field = await write("s1", "Sticky text", typed);
    const refuse = vi.spyOn(vault, "boardApply").mockRejectedValue(new Error("The disk is full"));
    await act(async () => fireEvent.blur(field));
    await waitFor(() => expect(useWorkspace.getState().toasts.at(-1)?.text).toMatch(/The disk is full.*kept/));
    return () => refuse.mockRestore();
  }
  const sticky = () => document.querySelector<HTMLElement>('.react-flow__node[data-id="s1"]')!;
  const controller = () => leaseBoard(MAIN, () => Promise.reject(new Error("held")), vault).board;

  it("that were refused stay on the sticky with a mark, are on this computer, and the window does not say Saved", async () => {
    const well = await refused("Inside, plus words");
    expect(sticky().textContent).toContain("Inside, plus words");
    expect(screen.getByRole("button", { name: "Not saved. Try again" })).toBeTruthy();
    expect(unsavedFor(MAIN)).toMatchObject({ body: "Inside, plus words", words: true, title: "Main" });
    expect(JSON.stringify(localStorage)).toContain("Inside, plus words");
    expect(useShell.getState().saveStates[MAIN]).toBe("failed");
    expect(hasUnsavedEdits()).toBe(true);
    well();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Not saved. Try again" })));
    await waitFor(async () => expect((await node("s1"))?.text).toBe("Inside, plus words"));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Not saved. Try again" })).toBeNull());
    expect(unsavedFor(MAIN)).toBeNull();
    expect(useShell.getState().saveStates[MAIN] ?? "saved").toBe("saved");
    expect(hasUnsavedEdits()).toBe(false);
  });

  it("that were refused are not thrown away by moving the sticky, nor by writing on in it", async () => {
    const well = await refused("Inside, a long thought");
    well();
    const board = await controller();
    await act(async () => void (await board.commit([{ kind: "place", id: "s1", x: 300, y: 80 }])));
    expect(sticky().textContent).toContain("a long thought");
    fireEvent.doubleClick(sticky());
    const field = (await screen.findByRole("textbox", { name: "Sticky text" })) as HTMLTextAreaElement;
    expect(field.value).toBe("Inside, a long thought");
    fireEvent.change(field, { target: { value: `${field.value}, and x` } });
    await act(async () => fireEvent.blur(field));
    await waitFor(async () => expect(await node("s1")).toMatchObject({ text: "Inside, a long thought, and x", x: 300 }));
    expect(unsavedFor(MAIN)).toBeNull();
  });

  it("are on this computer a moment after they are typed, while the field is still open", async () => {
    const field = await write("s1", "Sticky text", "Half a sen");
    await waitFor(() => expect(unsavedFor(MAIN)?.body).toBe("Half a sen"));
    await act(async () => fireEvent.blur(field));
    await waitFor(async () => expect((await node("s1"))?.text).toBe("Half a sen"));
    await waitFor(() => expect(unsavedFor(MAIN)).toBeNull());
  });

  it("on a new sticky that was refused stay where it is, and what is written on there goes with them", async () => {
    render(<BoardCanvas path={MAIN} />);
    await waitFor(() => expect(sticky()).toBeTruthy());
    const board = await controller();
    const refuse = vi.spyOn(vault, "boardApply").mockRejectedValue(new Error("The disk is full"));
    await act(async () => void (await board.commit([{ kind: "sticky", text: "Pasted words", x: 700, y: 0 }])));
    const id = board.doc.nodes.find((n) => n.text === "Pasted words")!.id;
    refuse.mockRestore();
    await act(async () => void (await board.commit([{ kind: "place", id, x: 720, y: 10 }])));
    await act(async () => void (await board.commit([{ kind: "text", id, text: "Pasted words, and more" }])));
    await waitFor(async () => expect((await vault.board(MAIN)).nodes.filter((n) => n.kind === "text")).toHaveLength(2));
    expect((await vault.board(MAIN)).nodes.at(-1)).toMatchObject({ text: "Pasted words, and more", x: 720, y: 10 });
    expect(board.unsaved).toBe(false);
  });
});

describe("a board that is renamed while it is open", () => {
  it("keeps its undo, and what is done meanwhile is written where it is then", async () => {
    const view = render(<BoardCanvas path={MAIN} />);
    await view.findByLabelText(/^Whiteboard:/);
    const lease = leaseBoard(MAIN, () => Promise.reject(new Error("it is held")), vault);
    const board = await lease.board;
    await act(async () => void (await board.commit([{ kind: "text", id: "s1", text: "Before" }])));
    const renamed = vault.renameBoard.bind(vault);
    vi.spyOn(vault, "renameBoard").mockImplementation(async (...args) => {
      const moved = await renamed(...args);
      // Written after the file has its new name, and before the window knows.
      void board.commit([{ kind: "sticky", text: "Meanwhile", x: 0, y: 600 }]);
      return moved;
    });
    let path: string | null = null;
    await act(async () => void (path = await renameBoard(MAIN, "Other name")));
    await act(async () => void (await board.flush()));
    const texts = async () => (await vault.board(path!)).nodes.map((n) => n.text);
    expect(board.path).toBe(path);
    expect(await texts()).toEqual(expect.arrayContaining(["Before", "Meanwhile"]));
    await act(async () => void (await board.undo()));
    await act(async () => void (await board.undo()));
    expect(await texts()).toContain("Inside");
    expect(useWorkspace.getState().toasts.some((t) => t.failed)).toBe(false);
    lease.release();
    rekeyBoard(path!);
  });
});
