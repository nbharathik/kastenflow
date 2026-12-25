// Stickies turned into notes and to-dos, and notes into stickies: one step,
// one undo, and places, colours and connections stay.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../../../workspace/preview/memory-vault";
import { useWorkspace } from "../../../workspace/store";
import { BoardController, type BoardDeps } from "./controller";
import { makeNotes, makeStickies, makeTodos, turnOver } from "./convert";
import { select } from "./store";

const BOARD = "projects/demo/boards/plan.canvas";

async function setup() {
  const vault = new MemoryVault({
    "projects/demo/_project.md": "---\ntitle: Demo\ntype: project\n---\n",
    [BOARD]: JSON.stringify({
      nodes: [
        { id: "a", type: "text", text: "Buy clay\nThe red one", x: 0, y: 0, width: 200, height: 100, color: "3" },
        { id: "b", type: "text", text: "Fire the kiln", x: 300, y: 0, width: 200, height: 100 },
        { id: "c", type: "text", text: "", x: 600, y: 0, width: 200, height: 100 },
      ],
      edges: [{ id: "e", fromNode: "a", toNode: "b" }],
      "x-kasten": { shape: { b: "ellipse" }, locked: ["a"] },
    }),
  });
  await useWorkspace.getState().connect({ client: vault });
  const toast = vi.fn();
  const deps: BoardDeps = { client: vault, notes: () => useWorkspace.getState().notes, toast, open: vi.fn(), create: async () => null, trash: async () => {}, refresh: () => useWorkspace.getState().refresh(), enter: vi.fn(), title: () => "Plan" };
  const board = new BoardController(BOARD, await vault.board(BOARD), deps);
  return { vault, board, toast };
}

const cards = async (vault: MemoryVault) => (await vault.list()).filter((n) => n.path.includes("/cards/"));

beforeEach(() => localStorage.clear());

describe("turning stickies into notes", () => {
  it("makes a note of each, where it stood, and undo and redo do it all in one step", async () => {
    const { vault, board, toast } = await setup();
    const before = board.doc;
    await makeNotes(board, ["a", "b", "c"]);
    expect((await cards(vault)).map((n) => n.title).sort()).toEqual(["Buy clay", "Fire the kiln"]);
    expect(toast).toHaveBeenLastCalledWith("Made 2 notes", expect.objectContaining({ label: "Undo" }));
    expect(board.node("a")).toMatchObject({ kind: "file", x: 0, y: 0, width: 200, height: 100, color: "3", locked: true, title: "Buy clay" });
    expect(board.node("c")!.kind).toBe("text");
    expect(board.doc.edges).toEqual(before.edges);
    expect(useWorkspace.getState().notes.some((n) => n.title === "Buy clay")).toBe(true);

    await board.undo();
    expect(board.doc.nodes).toEqual(before.nodes);
    expect(await cards(vault)).toEqual([]);
    expect(board.store.getState().canUndo).toBe(false);

    await board.redo();
    expect(board.node("b")).toMatchObject({ kind: "file", title: "Fire the kiln" });
    await board.undo();
    expect(board.doc.nodes).toEqual(before.nodes);
  });

  it("keeps a note somebody wrote in when it is undone", async () => {
    const { vault, board } = await setup();
    await makeNotes(board, ["b"]);
    const path = board.node("b")!.file!;
    const note = await vault.read(path);
    await vault.saveBody(path, "More.\n", note.hash);
    await board.undo();
    expect(board.node("b")).toMatchObject({ kind: "text", text: "Fire the kiln", shape: "ellipse" });
    expect((await vault.read(path)).text).toContain("More.");
  });

  it("makes to-dos that are in the lists, and stickies of notes again", async () => {
    const { vault, board } = await setup();
    await makeTodos(board, ["a"]);
    const path = board.node("a")!.file!;
    expect((await vault.read(path)).text).toContain("- [ ] Buy clay\n");
    expect((await vault.tasks()).map((t) => t.text)).toContain("Buy clay");
    await makeStickies(board, ["a"]);
    expect(board.node("a")).toMatchObject({ kind: "text", text: "Buy clay\n\nThe red one", color: "3" });
    expect((await vault.read(path)).meta.title).toBe("Buy clay");
    await board.undo();
    expect(board.node("a")).toMatchObject({ kind: "file", file: path });
  });

  it("goes both ways on one key", async () => {
    const { board } = await setup();
    expect(turnOver(board)).toBe(false);
    select(board.store, ["a", "b"]);
    expect(turnOver(board)).toBe(true);
    await vi.waitFor(() => expect(board.node("b")!.kind).toBe("file"));
    await board.flush();
    select(board.store, ["a", "b"]);
    expect(turnOver(board)).toBe(true);
    await vi.waitFor(() => expect(board.node("b")!.kind).toBe("text"));
  });
});
