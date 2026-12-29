// Work that must not get lost: letters typed ahead, words for a thing that is
// another one by now, drawings behind a refused change, and undo over renames.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BoardChange } from "../../../../lib/vault/types";
import { MemoryVault } from "../../../workspace/preview/memory-vault";
import { useWorkspace } from "../../../workspace/store";
import { useBoards } from "../../store";
import { boardDeps } from "../BoardCanvas";
import { writeIn } from "./by-keys";
import { cutSelection, lastCopied, pasteThings } from "./clipboard";
import { BoardController } from "./controller";
import { putEdge } from "./gestures";
import { select } from "./store";

const MAIN = "library/main.canvas";
const raw = {
  nodes: [
    { id: "s", type: "text", text: "Sticky", x: 0, y: 0, width: 200, height: 100, other: "kept" },
    { id: "t", type: "text", text: "Two", x: 400, y: 0, width: 200, height: 100 },
    { id: "c", type: "file", file: "library/clay.md", x: 0, y: 300, width: 200, height: 100, subpath: "#Part" },
  ],
  edges: [{ id: "e", fromNode: "s", toNode: "t" }],
};

let vault: MemoryVault;
let board: BoardController;
const file = async () => (await vault.board(MAIN)).nodes;
const texts = async () => (await file()).map((n) => n.text).filter(Boolean);

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault({ [MAIN]: JSON.stringify(raw), "library/clay.md": "---\ntitle: Clay\n---\nWet.\n" });
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), toasts: [] });
  await useBoards.getState().load();
  board = new BoardController(MAIN, await vault.board(MAIN), boardDeps(vault, MAIN));
});

const sticky = (y: number): BoardChange => ({ kind: "sticky", text: "", x: 0, y });

describe("letters typed ahead", () => {
  it("go to the sticky they were typed for when the next one is begun, and to one of their own when it is refused", async () => {
    const make = (y: number) => async () => (await board.commit([sticky(y)]))?.made[0] ?? null;
    const first = writeIn(board, make(600));
    board.store.setState({ ahead: "second thought" });
    const second = writeIn(board, make(800));
    await Promise.all([first, second]);
    await board.flush();
    expect((await file()).find((n) => n.y === 600)?.text).toBe("second thought");
    const third = writeIn(board, async () => null);
    board.store.setState({ ahead: "not lost" });
    await third;
    await board.flush();
    expect(await texts()).toContain("not lost");
  });
});

describe("words for something that changed elsewhere", () => {
  it("go on a sticky when the thing became a note, or the connection was taken away", async () => {
    await vault.boardApply(MAIN, [{ kind: "note", ids: ["t"] }]);
    await board.commit([{ kind: "text", id: "t", text: "Two and more" }]);
    await board.flush();
    expect(await texts()).toContain("Two and more");
    expect(board.saving).toBe("saved");
    board.store.setState({ editing: "e" });
    await vault.boardApply(MAIN, [{ kind: "unlink", ids: ["e"] }]);
    await board.refresh();
    putEdge(board, "e", { label: "leads to" });
    await board.flush();
    expect(await texts()).toContain("leads to");
  });
});

it("a refused change takes no drawing with it, neither its own nor those behind it", async () => {
  const apply = vault.boardApply.bind(vault);
  vi.spyOn(vault, "boardApply").mockRejectedValueOnce(new Error("file in use")).mockImplementation(apply);
  const stroke = (x: number): BoardChange => ({ kind: "draw", points: "0,0 10,10", x, y: 900, width: 10, height: 10, size: 2 });
  await Promise.all([1, 2, 3].map((x) => board.commit([stroke(x)])));
  expect((await file()).filter((n) => n.draw)).toHaveLength(2);
  expect(board.saving).toBe("failed");
  expect(board.doc.nodes.filter((n) => n.draw)).toHaveLength(3);
  await board.flush();
  expect((await file()).filter((n) => n.draw)).toHaveLength(3);
});

describe("undo", () => {
  it("brings back a card of a note that was renamed since", async () => {
    await board.commit([{ kind: "remove", ids: ["c"] }]);
    board.history.follow(new Map([["library/clay.md", "library/zebra.md"]]));
    const sent = vi.spyOn(vault, "boardApply");
    await board.undo();
    expect(sent.mock.calls[0]![1][0]).toMatchObject({ kind: "restore", nodes: [{ file: "library/zebra.md" }] });
  });

  it("goes forward again after the note made of a sticky was changed, to the same note", async () => {
    await board.commit([{ kind: "note", ids: ["s"] }]);
    const note = (await file()).find((n) => n.id === "s")!.file!;
    await vault.saveBody(note, "Mine now.\n", (await vault.read(note)).hash);
    await board.undo();
    expect((await file()).find((n) => n.id === "s")?.text).toBe("Sticky");
    await board.redo();
    expect((await file()).find((n) => n.id === "s")?.file).toBe(note);
    expect(board.history.canRedo).toBe(false);
  });
});

it("what is cut is put down with what another app keeps on it", async () => {
  select(board.store, ["s", "c"]);
  cutSelection(board);
  await pasteThings(board, lastCopied()!, { x: 900, y: 900 });
  const items = JSON.parse((vault as unknown as { data: { boards: Record<string, string> } }).data.boards[MAIN]!) as typeof raw;
  expect(items.nodes.find((n) => n.text === "Sticky")).toMatchObject({ other: "kept" });
  expect(items.nodes.find((n) => n.type === "file")).toMatchObject({ subpath: "#Part" });
});
