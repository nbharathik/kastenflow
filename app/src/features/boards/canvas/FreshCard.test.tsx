// A new card nobody wrote on leaves no empty note behind, however it goes; one with words keeps them.

import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, expect, it } from "vitest";

import { loadNotePage } from "../../workspace/page/LazyNotePage";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { derive } from "../../workspace/store-layout";
import { useWorkspace } from "../../workspace/store";
import { initialLayout } from "../../workspace/tabs";
import { useBoards } from "../store";
import { BoardView, boardDeps } from "./BoardCanvas";
import { BoardController } from "./state/controller";
import { newCard } from "./state/making";
import { select } from "./state/store";
import { mockReactFlow } from "./test/flow-mocks";
import { forgetTrails } from "./trail";

const MAIN = "library/main.canvas";
let vault: MemoryVault;

beforeAll(mockReactFlow);
// The page editor is a big part of the app to load on a busy machine.
beforeAll(async () => void (await loadNotePage()), 60_000);
beforeEach(async () => {
  localStorage.clear();
  forgetTrails();
  vault = new MemoryVault({ [MAIN]: JSON.stringify({ nodes: [{ id: "s1", type: "text", text: "A sticky", x: 0, y: 0, width: 260, height: 120 }], edges: [], "x-kasten": { title: "Main" } }) });
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  await useBoards.getState().load();
});
afterEach(cleanup);

async function open() {
  const board = new BoardController(MAIN, await vault.board(MAIN), boardDeps(vault, MAIN));
  const view = render(<BoardView board={board} />);
  let id = "";
  await act(async () => void (id = (await newCard(board, { x: 900, y: 0 }))!));
  const path = board.node(id)!.file!;
  const files = async () => (await vault.list()).map((n) => n.path);
  expect(await files()).toContain(path);
  return { board, view, id, path, files };
}

it("takes the empty note along when the card is undone, and brings both back", async () => {
  const { board, path, files } = await open();
  await act(async () => board.undo());
  expect(board.doc.nodes).toHaveLength(1);
  expect(await files()).not.toContain(path);
  await act(async () => board.redo());
  expect(board.doc.nodes.map((n) => n.file)).toContain(path);
  expect(await files()).toContain(path);
  // And once more, the other way.
  await act(async () => board.undo());
  expect(await files()).not.toContain(path);
});

it("keeps a note that was written in when its card is undone", async () => {
  const { board, path, files } = await open();
  const note = await vault.read(path);
  await vault.saveBody(path, "Words.\n", note.hash);
  await act(async () => board.undo());
  expect(board.doc.nodes).toHaveLength(1);
  expect(await files()).toContain(path);
});

it("takes a new card away when it is left without a word, and leaves nothing to redo", async () => {
  const { board, path, files } = await open();
  await act(async () => board.store.setState({ focusCard: null }));
  await act(async () => select(board.store, ["s1"]));
  await waitFor(() => expect(board.doc.nodes).toHaveLength(1));
  await waitFor(async () => expect(await files()).not.toContain(path));
  expect(board.store.getState()).toMatchObject({ canUndo: false, canRedo: false, fresh: null });
});

it("keeps a new card that was moved, or written on, when it is left", async () => {
  const { board, id, path, files } = await open();
  await act(async () => void (await board.commit([{ kind: "place", id, x: 500, y: 500 }])));
  await act(async () => board.store.setState({ focusCard: null }));
  await act(async () => select(board.store, []));
  await waitFor(() => expect(board.store.getState().fresh).toBeNull());
  expect(board.node(id)).toBeTruthy();
  expect(await files()).toContain(path);
});

it("goes back to the board from the title with Escape, the card still chosen", async () => {
  const { board, view, id } = await open();
  const title = await waitFor(() => {
    const field = view.container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Page title"]');
    expect(field).toBeTruthy();
    return field!;
  }, { timeout: 8000 });
  act(() => title.focus());
  fireEvent.keyDown(title, { key: "Escape" });
  expect(document.activeElement).toBe(view.container.querySelector(".kasten-board"));
  expect(board.store.getState().nodes.find((n) => n.selected)?.id).toBe(id);
});
