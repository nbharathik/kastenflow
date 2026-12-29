// Undo on a board that others change too (an assistant, another app, a sync):
// what somebody changed since is left as it is and said, the rest is undone,
// and an undo the file did not take can be tried again.

import { describe, expect, it, vi } from "vitest";

import type { BoardChange } from "../../../../lib/vault/types";
import { MemoryVault } from "../../../workspace/preview/memory-vault";
import { BoardController, type BoardDeps } from "./controller";
import { nodesChanged } from "./store";

const BOARD = "projects/demo/boards/plan.canvas";

async function setup(more: { nodes?: object[]; edges?: object[] } = {}) {
  const vault = new MemoryVault({
    "projects/demo/_project.md": "---\ntitle: Demo\ntype: project\n---\n",
    "projects/demo/cards/a.md": "---\ntitle: A\n---\nA.\n",
    "projects/demo/cards/b.md": "---\ntitle: B\n---\nB.\n",
    [BOARD]: JSON.stringify({
      nodes: [
        { id: "c", type: "file", file: "projects/demo/cards/a.md", x: 0, y: 0, width: 320, height: 180 },
        { id: "t", type: "text", text: "Tea", x: 400, y: 0, width: 260, height: 120 },
        { id: "u", type: "text", text: "Umbrella", x: 400, y: 600, width: 260, height: 120 },
        { id: "v", type: "text", text: "Violin", x: 800, y: 600, width: 260, height: 120 },
        ...(more.nodes ?? []),
      ],
      edges: [{ id: "e", fromNode: "c", toNode: "t" }, ...(more.edges ?? [])],
      "x-kasten": { cardSize: { c: "title" } },
    }),
  });
  const toast = vi.fn();
  const deps = { client: vault, notes: () => [], toast, open: vi.fn(), create: async () => null, trash: async () => {}, enter: vi.fn(), title: () => "Plan" } as BoardDeps;
  const board = new BoardController(BOARD, await vault.board(BOARD), deps);
  /** Somebody else's change, which the window has not heard of yet. */
  const other = (...changes: BoardChange[]) => vault.boardApply(BOARD, changes);
  const file = () => vault.board(BOARD);
  const node = async (id: string) => (await file()).nodes.find((n) => n.id === id);
  return { vault, board, toast, other, file, node };
}

const move = (id: string, x: number, y: number): BoardChange => ({ kind: "place", id, x, y });

describe("undo after somebody else's change", () => {
  it.each([
    ["seen by the window", true],
    ["not seen yet", false],
  ])("leaves words written over since as they are, %s", async (_name, seen) => {
    const { board, toast, other, node } = await setup();
    await board.commit([{ kind: "text", id: "t", text: "Green tea" }]);
    await other({ kind: "text", id: "t", text: "Green tea, two cups" });
    if (seen) await board.refresh();
    await board.undo();
    expect((await node("t"))?.text).toBe("Green tea, two cups");
    expect(board.node("t")?.text).toBe("Green tea, two cups");
    expect(toast).toHaveBeenCalledOnce();
    expect(toast).toHaveBeenCalledWith("“Green tea, two cups” was changed since, so it stays as it is");
    // The step is used up: there is nothing of it left to undo or to redo.
    expect(board.store.getState()).toMatchObject({ canUndo: false, canRedo: false });
  });

  it("undoes a move and keeps the colour and the words somebody gave the thing", async () => {
    const { board, toast, other, node } = await setup();
    await board.commit([move("t", 10, 10)]);
    await other({ kind: "color", ids: ["t"], color: "3" }, { kind: "text", id: "t", text: "Black tea" });
    await board.undo();
    expect(await node("t")).toMatchObject({ x: 400, y: 0, color: "3", text: "Black tea" });
    expect(toast).not.toHaveBeenCalled();
    await board.redo();
    expect(await node("t")).toMatchObject({ x: 10, y: 10, color: "3", text: "Black tea" });
  });

  it("undoes the rest of a move of many, and names what it left", async () => {
    const { board, toast, other, file, node } = await setup();
    await board.commit([move("t", 1, 1), move("u", 2, 2), move("v", 3, 3)]);
    await other(move("u", 50, 50));
    await board.undo();
    expect((await file()).nodes.filter((n) => n.kind === "text").map((n) => [n.id, n.x, n.y])).toEqual([
      ["t", 400, 0],
      ["u", 50, 50],
      ["v", 800, 600],
    ]);
    expect(toast).toHaveBeenCalledWith("Undone, but “Umbrella” was changed since, so it stays as it is");
    // Doing it again moves what was moved back, and no more.
    await board.redo();
    expect(await node("t")).toMatchObject({ x: 1, y: 1 });
    expect(await node("u")).toMatchObject({ x: 50, y: 50 });
    expect(toast).toHaveBeenCalledOnce();
  });

  it("undoes the rest when one of the things is not there any more", async () => {
    const { board, toast, other, node } = await setup();
    await board.commit([move("t", 1, 1), move("u", 2, 2)]);
    await other({ kind: "remove", ids: ["u"] });
    await board.undo();
    expect(await node("t")).toMatchObject({ x: 400, y: 0 });
    expect(await node("u")).toBeUndefined();
    expect(toast).toHaveBeenCalledWith("Undone, but “Umbrella” was deleted since");
  });

  it("says how many when it left more than one", async () => {
    const { board, toast, other, node } = await setup();
    await board.commit([move("t", 1, 1), move("u", 2, 2), move("v", 3, 3)]);
    await other(move("u", 50, 50), move("v", 60, 60));
    await board.undo();
    expect(await node("t")).toMatchObject({ x: 400, y: 0 });
    expect(toast).toHaveBeenCalledWith("Undone, but 2 things were changed since, so they stay as they are");
  });

  it.each<[string, (id: string) => BoardChange]>([
    ["wrote in it", (id) => ({ kind: "text", id, text: "From somebody" })],
    ["connected it", (id) => ({ kind: "connect", from: id, to: "t" })],
    ["moved it", (id) => move(id, 5, 5)],
  ])("does not take away what it made once somebody %s", async (_name, change) => {
    const { board, toast, other, file, node } = await setup();
    const made = (await board.commit([{ kind: "sticky", text: "Mine", x: 900, y: 0 }]))!.made[0]!;
    await other(change(made));
    const theirs = await file();
    await board.undo();
    expect(await node(made)).toBeDefined();
    expect(await file()).toEqual(theirs);
    expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^“.+” was changed since, so it stays as it is$/));
  });

  it("keeps the connection of something it made that somebody wrote in", async () => {
    const { board, other, file } = await setup();
    const group = "child:t";
    const child = (await board.commit([{ kind: "sticky", text: "", x: 900, y: 0 }], { group }))!.made[0]!;
    await board.commit([{ kind: "connect", from: "t", to: child }], { group });
    await other({ kind: "text", id: child, text: "Sugar" });
    await board.undo();
    const { nodes, edges } = await file();
    expect(nodes.find((n) => n.id === child)?.text).toBe("Sugar");
    expect(edges.filter((e) => e.to === child)).toHaveLength(1);
  });

  it("keeps the words in something it made and wrote in when somebody moved it", async () => {
    const { board, other, node } = await setup();
    const group = "new:sticky";
    const made = (await board.commit([{ kind: "sticky", text: "", x: 900, y: 0 }], { group }))!.made[0]!;
    await board.commit([{ kind: "text", id: made, text: "Sugar" }], { group });
    await other(move(made, 5, 5));
    await board.undo();
    expect(await node(made)).toMatchObject({ text: "Sugar", x: 5, y: 5 });
  });

  it("says so when what it would take away is gone already", async () => {
    const { board, toast, other } = await setup();
    const made = (await board.commit([{ kind: "sticky", text: "Mine", x: 900, y: 0 }]))!.made[0]!;
    await other({ kind: "remove", ids: [made] });
    await board.undo();
    expect(toast).toHaveBeenCalledWith("“Mine” was deleted since, so there is nothing to undo");
  });

  it("puts a deleted card back when what it was connected to is gone by now", async () => {
    const { board, other, file, node } = await setup();
    await board.commit([{ kind: "remove", ids: ["c"] }]);
    await other({ kind: "remove", ids: ["t"] });
    await board.undo();
    expect(await node("c")).toMatchObject({ kind: "file", size: "title" });
    expect((await file()).edges).toEqual([]);
  });

  it("does not put a second card for a note that is on the board again", async () => {
    const { board, toast, other, file } = await setup();
    await board.commit([{ kind: "remove", ids: ["c", "u"] }]);
    await other({ kind: "card", path: "projects/demo/cards/a.md", x: 700, y: 700 });
    await board.undo();
    const { nodes } = await file();
    expect(nodes.filter((n) => n.kind === "file").map((n) => [n.x, n.y])).toEqual([[700, 700]]);
    expect(nodes.some((n) => n.id === "u")).toBe(true);
    expect(toast).toHaveBeenCalledWith("Undone, but “A” was changed since, so it stays as it is");
  });

  it("brings back what somebody wrote in a thing just before it was deleted", async () => {
    const { board, other, file, node } = await setup();
    await other({ kind: "text", id: "t", text: "Tea with milk" }, { kind: "connect", from: "t", to: "u" });
    const before = await file();
    await board.commit([{ kind: "remove", ids: ["t"] }]);
    await board.undo();
    expect((await node("t"))?.text).toBe("Tea with milk");
    expect((await file()).edges).toHaveLength(before.edges.length);
  });

  it("brings back what somebody wrote just before it was written over", async () => {
    const { board, other, node } = await setup();
    await other({ kind: "text", id: "t", text: "Tea with milk" });
    await board.commit([{ kind: "text", id: "t", text: "Coffee" }]);
    await board.undo();
    expect((await node("t"))?.text).toBe("Tea with milk");
  });

  it("brings back what another app keeps on a thing and this one does not know", async () => {
    const theirs = {
      nodes: [
        { id: "g", type: "group", label: "Trip", background: "sea.png", backgroundStyle: "cover", x: 0, y: 900, width: 600, height: 400 },
        { id: "p", type: "file", file: "projects/demo/cards/b.md", subpath: "#Part", x: 40, y: 940, width: 320, height: 180 },
      ],
      edges: [{ id: "f", fromNode: "p", toNode: "g", style: { width: 3 } }],
    };
    const { vault, board } = await setup(theirs);
    const raw = () => JSON.parse((vault as unknown as { data: { boards: Record<string, string> } }).data.boards[BOARD]!) as typeof theirs;
    const seen = (doc: typeof theirs) => [...doc.nodes, ...doc.edges].filter((item) => ["g", "p", "f"].includes(item.id)).sort((a, b) => a.id.localeCompare(b.id));
    const before = seen(raw());
    await board.commit([{ kind: "remove", ids: ["g", "p"] }]);
    await board.undo();
    expect(seen(raw())).toEqual(before);
    await board.redo();
    expect(seen(raw())).toEqual([]);
    await board.undo();
    expect(seen(raw())).toEqual(before);
    await board.commit([{ kind: "unlink", ids: ["f"] }]);
    await board.undo();
    expect(seen(raw())).toEqual(before);
  });

  it("does not count a rename of the note as a change to its card", async () => {
    const { vault, board, node, toast } = await setup();
    const made = (await board.commit([{ kind: "card", path: "projects/demo/cards/b.md", x: 900, y: 0 }]))!.made[0]!;
    await vault.rename("projects/demo/cards/b.md", "Bee");
    expect(await node(made)).toMatchObject({ title: "Bee" });
    await board.undo();
    expect(await node(made)).toBeUndefined();
    expect(toast).not.toHaveBeenCalled();
  });

  it("goes on with the step before when the last one had nothing left to undo", async () => {
    const { board, other, node } = await setup();
    await board.commit([move("u", 2, 2)]);
    await board.commit([{ kind: "text", id: "t", text: "Green tea" }]);
    await other({ kind: "text", id: "t", text: "No tea" });
    await board.undo();
    await board.undo();
    expect((await node("t"))?.text).toBe("No tea");
    expect(await node("u")).toMatchObject({ x: 400, y: 600 });
  });

  it("does not join a step with one before it when somebody changed the thing in between", async () => {
    const { board, other, node } = await setup();
    const group = "nudge:t";
    await board.commit([move("t", 401, 0)], { group });
    await other(move("t", 700, 700));
    await board.refresh();
    await board.commit([move("t", 701, 700)], { group });
    await board.undo();
    expect(await node("t")).toMatchObject({ x: 700, y: 700 });
    await board.undo();
    expect(await node("t")).toMatchObject({ x: 700, y: 700 });
  });

  it("leaves the same alone when redoing", async () => {
    const { board, toast, other, node } = await setup();
    await board.commit([{ kind: "remove", ids: ["t", "u"] }]);
    await board.undo();
    await other({ kind: "text", id: "t", text: "Tea after all" });
    await board.redo();
    expect((await node("t"))?.text).toBe("Tea after all");
    expect(await node("u")).toBeUndefined();
    expect(toast).toHaveBeenCalledWith("Redone, but “Tea after all” was changed since, so it stays as it is");
  });
});

describe("an undo the file does not take", () => {
  it("is not lost: it says so and works when it is tried again", async () => {
    const { vault, board, toast, node } = await setup();
    await board.commit([move("t", 10, 10)]);
    await board.commit([move("t", 20, 20)]);
    vi.spyOn(vault, "boardApply").mockRejectedValueOnce(new Error("The disk is full"));
    await board.undo();
    expect(toast).toHaveBeenCalledWith("The board was not changed: The disk is full", "failed");
    expect(board.node("t")).toMatchObject({ x: 20, y: 20 });
    expect(board.store.getState()).toMatchObject({ canUndo: true, canRedo: false });
    await board.undo();
    expect(await node("t")).toMatchObject({ x: 10, y: 10 });
    await board.undo();
    expect(await node("t")).toMatchObject({ x: 400, y: 0 });
  });

  it("is not lost when it is a redo", async () => {
    const { vault, board, node } = await setup();
    await board.commit([move("t", 10, 10)]);
    await board.undo();
    vi.spyOn(vault, "boardApply").mockRejectedValueOnce(new Error("The disk is full"));
    await board.redo();
    expect(board.store.getState()).toMatchObject({ canUndo: false, canRedo: true });
    await board.redo();
    expect(await node("t")).toMatchObject({ x: 10, y: 10 });
  });

  it("does not bar the steps before it when it can never work", async () => {
    const { board, toast, node } = await setup({ nodes: [{ id: "r", type: "link", url: "obsidian://open?vault=Old", color: "red", x: 0, y: 900, width: 300, height: 100 }] });
    await board.commit([move("t", 10, 10)]);
    await board.commit([{ kind: "color", ids: ["r"], color: "3" }]);
    await board.commit([{ kind: "text", id: "r", text: "https://example.com" }]);
    await board.undo();
    expect(toast).toHaveBeenLastCalledWith(expect.stringContaining("Not a web address"), "failed");
    await board.undo();
    expect(toast).toHaveBeenLastCalledWith(expect.stringContaining("Not a board colour"), "failed");
    await board.undo();
    expect(await node("t")).toMatchObject({ x: 400, y: 0 });
    expect(await node("r")).toMatchObject({ url: "https://example.com", color: "3" });
  });

  it("is not the step before, when the gesture it was meant for was refused", async () => {
    const { vault, board, toast, node } = await setup();
    await board.commit([move("t", 10, 10)]);
    vi.spyOn(vault, "boardApply").mockRejectedValueOnce(new Error("The disk is full"));
    const refused = board.commit([move("t", 20, 20)]);
    await board.undo();
    await refused;
    expect(await node("t")).toMatchObject({ x: 10, y: 10 });
    expect(toast).toHaveBeenCalledOnce();
    await board.undo();
    expect(await node("t")).toMatchObject({ x: 400, y: 0 });
  });

  it("ends the presses behind it with one notice, and leaves every step", async () => {
    const { vault, board, toast, node } = await setup();
    for (let x = 1; x <= 6; x++) await board.commit([move("t", x, 0)]);
    const apply = vault.boardApply.bind(vault);
    let calls = 0;
    const spy = vi.spyOn(vault, "boardApply").mockImplementation(async (path, changes) => {
      if (++calls === 3) throw new Error("The disk is full");
      return apply(path, changes);
    });
    await Promise.all([board.undo(), board.undo(), board.undo(), board.undo(), board.undo()]);
    expect(toast).toHaveBeenCalledOnce();
    expect(await node("t")).toMatchObject({ x: 4 });
    spy.mockRestore();
    for (const x of [3, 2, 1, 400]) {
      await board.undo();
      expect(await node("t")).toMatchObject({ x });
    }
    expect(board.store.getState().canUndo).toBe(false);
  });
});

describe("undo pressed quickly", () => {
  it("takes the steps back one by one, in order, whatever is still on its way", async () => {
    const { board, node, toast } = await setup();
    const before = await node("t");
    for (let i = 0; i < 20; i++) void board.commit(i % 2 ? [{ kind: "text", id: "t", text: `Tea ${i}` }] : [move("t", i, i)]);
    await Promise.all(Array.from({ length: 20 }, () => board.undo()));
    expect(await node("t")).toEqual(before);
    await Promise.all(Array.from({ length: 20 }, () => board.redo()));
    expect(await node("t")).toMatchObject({ x: 18, y: 18, text: "Tea 19" });
    expect(toast).not.toHaveBeenCalled();
  });

  it("takes a run of nudges back in one go, without every stop on the way", async () => {
    const { vault, board, node } = await setup();
    const group = { group: "nudge:t,u" };
    for (let i = 1; i <= 30; i++) await board.commit([move("t", 400 + i, 0), move("u", 400 + i, 600)], group);
    const apply = vi.spyOn(vault, "boardApply");
    await board.undo();
    expect(apply.mock.calls[0]![1]).toEqual([move("u", 400, 600), move("t", 400, 0)]);
    expect(await node("t")).toMatchObject({ x: 400, y: 0 });
    expect(board.store.getState().canUndo).toBe(false);
  });

  it("while something is dragged: the drop is a step of its own", async () => {
    const { board, node } = await setup();
    await board.commit([move("t", 10, 10)]);
    board.dragStart(["t"]);
    nodesChanged(board.store, [{ id: "t", type: "position", position: { x: 300, y: 300 }, dragging: true }], board.dragging);
    await board.undo();
    // It stays under the pointer until it is let go.
    expect(board.store.getState().nodes.find((n) => n.id === "t")!.position).toEqual({ x: 300, y: 300 });
    nodesChanged(board.store, [{ id: "t", type: "position", position: { x: 320, y: 320 }, dragging: false }], board.dragging);
    board.dragStop();
    await board.queue.idle();
    expect(await node("t")).toMatchObject({ x: 320, y: 320 });
    await board.undo();
    expect(await node("t")).toMatchObject({ x: 400, y: 0 });
  });

  it("shows at once, before the file has it", async () => {
    const { board } = await setup();
    await board.commit([move("t", 10, 10)]);
    const undone = board.undo();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(board.node("t")).toMatchObject({ x: 400, y: 0 });
    await undone;
  });
});
