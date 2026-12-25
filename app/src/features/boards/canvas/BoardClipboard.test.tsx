// Copy, cut, paste and duplicate on a board: copies get new ids, keep the
// lines between them, undo in one step, and a note's card goes on a board
// only once.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { derive } from "../../workspace/store-layout";
import { useWorkspace } from "../../workspace/store";
import { initialLayout } from "../../workspace/tabs";
import { useBoards } from "../store";
import { BoardCanvas } from "./BoardCanvas";
import { contents } from "./model/sections";
import { mockReactFlow } from "./test/flow-mocks";
import { forgetTrails } from "./trail";

const MAIN = "library/main.canvas";
const OTHER = "library/other.canvas";
const SEED = {
  "library/idea.md": "---\ntitle: Idea\n---\nAn idea\n",
  [MAIN]: JSON.stringify({
    nodes: [
      { id: "s1", type: "text", text: "A sticky", x: 0, y: 0, width: 260, height: 120 },
      { id: "c1", type: "file", file: "library/idea.md", x: 400, y: 0, width: 320, height: 180 },
    ],
    edges: [{ id: "e1", fromNode: "s1", toNode: "c1" }],
    "x-kasten": { title: "Main" },
  }),
  [OTHER]: JSON.stringify({ nodes: [], edges: [], "x-kasten": { title: "Other" } }),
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

async function open(path: string, count: number) {
  const view = render(<BoardCanvas path={path} />);
  const board = await view.findByLabelText(/^Whiteboard:/);
  await waitFor(() => expect(view.container.querySelectorAll(".react-flow__node")).toHaveLength(count));
  return { view, board };
}

const onBoard = async (path: string) => vault.board(path);
const key = (board: HTMLElement, k: string) => act(async () => fireEvent.keyDown(board, { key: k, ctrlKey: true }));

/** The system's clipboard, as the browser hands it to the events of copy, cut and paste. */
class Clipboard {
  private data = new Map<string, string>();
  files: File[] = [];
  setData = (type: string, text: string) => void this.data.set(type, text);
  getData = (type: string) => this.data.get(type) ?? "";
}
const clip = async (kind: "copy" | "cut" | "paste", board: HTMLElement, data: Clipboard) => {
  board.focus();
  const event = Object.assign(new Event(kind, { bubbles: true, cancelable: true }), { clipboardData: data });
  await act(async () => void document.body.dispatchEvent(event));
  return event.defaultPrevented;
};

describe("the board's clipboard", () => {
  it("duplicates the selection beside itself, but not a note's card, and undoes it in one step", async () => {
    const { board } = await open(MAIN, 2);
    await key(board, "a");
    await key(board, "d");
    await waitFor(async () => expect((await onBoard(MAIN)).nodes).toHaveLength(3));
    const copy = (await onBoard(MAIN)).nodes.find((n) => n.kind === "text" && n.id !== "s1")!;
    expect(copy).toMatchObject({ text: "A sticky", x: 24, y: 24 });
    expect(useWorkspace.getState().toasts.at(-1)?.text).toBe("Pasted 1; 1 card is on this board already");
    await key(board, "z");
    await waitFor(async () => expect((await onBoard(MAIN)).nodes.map((n) => n.id).sort()).toEqual(["c1", "s1"]));
  });

  it("copies onto another board with the lines between the copied things", async () => {
    const first = await open(MAIN, 2);
    await key(first.board, "a");
    const system = new Clipboard();
    await clip("copy", first.board, system);
    expect(system.getData("text/plain")).toBe("A sticky\nIdea");
    cleanup();
    const second = await open(OTHER, 0);
    await clip("paste", second.board, system);
    await waitFor(async () => expect((await onBoard(OTHER)).nodes).toHaveLength(2));
    const pasted = await onBoard(OTHER);
    expect(pasted.nodes.map((n) => n.kind).sort()).toEqual(["file", "text"]);
    expect(pasted.nodes.every((n) => n.id !== "s1" && n.id !== "c1")).toBe(true);
    expect(pasted.edges).toHaveLength(1);
    expect(new Set([pasted.edges[0]!.from, pasted.edges[0]!.to])).toEqual(new Set(pasted.nodes.map((n) => n.id)));
  });

  it("takes along what a section holds, and puts the copy where neither holds what is in the other", async () => {
    vault = new MemoryVault({
      [MAIN]: JSON.stringify({
        nodes: [
          { id: "g", type: "group", label: "Ideas", x: -40, y: -80, width: 700, height: 300 },
          { id: "a", type: "text", text: "A", x: 0, y: 0, width: 260, height: 120 },
          { id: "b", type: "text", text: "B", x: 360, y: 0, width: 260, height: 120 },
        ],
        edges: [{ id: "e", fromNode: "a", toNode: "b" }],
        "x-kasten": { title: "Main" },
      }),
    });
    useWorkspace.setState({ client: vault, notes: [] });
    await useBoards.getState().load();
    const { view, board } = await open(MAIN, 3);
    await act(async () => fireEvent.click(view.container.querySelector('.react-flow__node[data-id="g"]')!, { shiftKey: true }));
    await key(board, "d");
    await waitFor(async () => expect((await onBoard(MAIN)).nodes).toHaveLength(6));
    const { nodes, edges } = await onBoard(MAIN);
    expect(edges).toHaveLength(2);
    for (const section of nodes.filter((n) => n.kind === "group")) expect(contents(nodes, section).map((n) => n.text)).toEqual(["A", "B"]);
    // The copy of the section is chosen, not what is in it, as before.
    const chosen = [...view.container.querySelectorAll<HTMLElement>(".react-flow__node.selected")].map((el) => el.dataset.id);
    expect(chosen).toEqual(nodes.filter((n) => n.kind === "group" && n.id !== "g").map((n) => n.id));
    await key(board, "z");
    await waitFor(async () => expect((await onBoard(MAIN)).nodes).toHaveLength(3));
  });

  it("cuts the selection off the board, and the note stays", async () => {
    const { board } = await open(MAIN, 2);
    await key(board, "a");
    await clip("cut", board, new Clipboard());
    await waitFor(async () => expect((await onBoard(MAIN)).nodes).toHaveLength(0));
    expect((await vault.list()).some((n) => n.path === "library/idea.md")).toBe(true);
  });
});

describe("pasting what was copied elsewhere", () => {
  const words = (text: string) => {
    const system = new Clipboard();
    system.setData("text/plain", text);
    return system;
  };

  it("takes the newest copy, not the board's own older one", async () => {
    const { board } = await open(MAIN, 2);
    await key(board, "a");
    await clip("copy", board, new Clipboard());
    await clip("paste", board, words("https://example.com/new"));
    await waitFor(async () => expect((await onBoard(MAIN)).nodes).toHaveLength(3));
    expect((await onBoard(MAIN)).nodes.at(-1)).toMatchObject({ kind: "link", url: "https://example.com/new" });
  });

  it("puts words on one sticky and splits it when asked, each one step to undo", async () => {
    const { board } = await open(OTHER, 0);
    await clip("paste", board, words("- one\n- two\n- three"));
    await waitFor(async () => expect((await onBoard(OTHER)).nodes.map((n) => n.text)).toEqual(["- one\n- two\n- three"]));
    const offer = useWorkspace.getState().toasts.at(-1)!;
    expect(offer.action?.label).toBe("Split into 3 stickies");
    await act(async () => void offer.action!.run());
    await waitFor(async () => expect((await onBoard(OTHER)).nodes.map((n) => n.text)).toEqual(["one", "two", "three"]));
    await key(board, "z");
    await waitFor(async () => expect((await onBoard(OTHER)).nodes.map((n) => n.text)).toEqual(["- one\n- two\n- three"]));
  });

  it("leaves the paste to a field being written in", async () => {
    const { view, board } = await open(MAIN, 2);
    await act(async () => fireEvent.doubleClick(view.container.querySelector('.react-flow__node[data-id="s1"]')!));
    const field = await screen.findByLabelText("Sticky text");
    field.focus();
    const event = Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData: words("https://example.com") });
    field.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
    expect((await onBoard(MAIN)).nodes).toHaveLength(2);
    board.focus();
  });
});

describe("find on a board", () => {
  it("lists what is on the board by its words and selects the pick", async () => {
    const { view, board } = await open(MAIN, 2);
    await key(board, "f");
    const finder = screen.getByRole("dialog", { name: "Find on this board" });
    expect(within(finder).getAllByRole("option").map((o) => o.textContent)).toEqual([expect.stringContaining("A sticky"), expect.stringContaining("Idea")]);
    fireEvent.change(within(finder).getByRole("textbox"), { target: { value: "idea" } });
    await act(async () => fireEvent.click(within(finder).getByRole("option", { name: /Idea/ })));
    expect(screen.queryByRole("dialog", { name: "Find on this board" })).toBeNull();
    await waitFor(() => expect(view.container.querySelector('.react-flow__node[data-id="c1"]')?.classList.contains("selected")).toBe(true));
  });
});
