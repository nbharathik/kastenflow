// A whole whiteboard renamed, copied and moved from its tile, by right-click
// and from the title of the open board, with what named it following.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../workspace/preview/memory-vault";
import { usePrefs } from "../workspace/prefs";
import { derive } from "../workspace/store-layout";
import { useWorkspace } from "../workspace/store";
import { initialLayout } from "../workspace/tabs";
import { duplicateBoard, moveBoard, renameBoard } from "./actions";
import { BoardsHome } from "./BoardsHome";
import { BoardCanvas } from "./canvas/BoardCanvas";
import { heldBoards } from "./canvas/state/registry";
import { mockReactFlow } from "./canvas/test/flow-mocks";
import { forgetTrails, rememberView, trailFollows, viewOf } from "./canvas/trail";
import RenameBoard from "./RenameBoard";
import { useRenameBoard } from "./rename-request";
import { useBoards } from "./store";

const READING = "library/reading.canvas";
const ATLAS = "library/atlas.canvas";
const board = (title: string, nodes: object[] = []) => JSON.stringify({ nodes, edges: [], "x-kasten": { title } });
const SEED = {
  "projects/trip/_project.md": "---\ntitle: Summer trip\ntype: project\n---\nPlans.\n",
  "library/notes.md": "---\ntitle: Notes\n---\n![[library/reading.canvas]] [[reading.canvas|map]] [[Reading map.canvas]] [a](kasten:board/library/reading.canvas?node=n) `[[reading.canvas]]`\n",
  [READING]: board("Reading map", [{ id: "a", type: "text", text: "Pack", x: 0, y: 0, width: 260, height: 120 }]),
  [ATLAS]: board("Atlas", [
    { id: "n", type: "file", file: READING, x: 0, y: 0, width: 320, height: 180 },
    { id: "w", type: "text", text: "see [[reading.canvas]]", x: 0, y: 300, width: 260, height: 120 },
  ]),
};

let vault: MemoryVault;
beforeAll(mockReactFlow);
beforeEach(async () => {
  localStorage.clear();
  forgetTrails();
  vault = new MemoryVault(SEED);
  usePrefs.setState({ favourites: [READING] });
  useRenameBoard.setState({ request: null });
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], stackOpen: false, recent: [READING], toasts: [] });
  await useBoards.getState().load();
});
afterEach(cleanup);

const notice = () => useWorkspace.getState().toasts.at(-1)!;
const files = async () => (await vault.boards()).map((b) => b.path).sort();
const undo = () => act(async () => void (await notice().action!.run()));
const choose = (name: string | RegExp) => act(async () => fireEvent.click(screen.getByRole("menuitem", { name })));

describe("a whole whiteboard", () => {
  it("is renamed with its links, embeds, cards, favourites and open tab, and Undo puts it all back", async () => {
    act(() => useWorkspace.getState().openPath(READING));
    const before = (await vault.read("library/notes.md")).text;
    await act(async () => void (await renameBoard(READING, "Summer plans")));
    const now = "library/summer-plans.canvas";
    expect(await files()).toEqual([ATLAS, now]);
    expect((await vault.read("library/notes.md")).text).toContain(`![[${now}]] [[summer-plans.canvas|map]] [[summer-plans.canvas]] [a](kasten:board/${now}?node=n) \`[[reading.canvas]]\``);
    expect((await vault.board(ATLAS)).nodes.map((n) => n.file ?? n.text)).toEqual([now, "see [[summer-plans.canvas]]"]);
    expect(useWorkspace.getState().place).toEqual({ view: "boards", path: now });
    expect(useWorkspace.getState().recent).toContain(now);
    expect(usePrefs.getState().favourites).toEqual([now]);
    expect(notice().text).toBe("Renamed “Reading map” to “Summer plans”");

    await undo();
    expect(useWorkspace.getState().place).toEqual({ view: "boards", path: "library/reading-map.canvas" });
    expect((await vault.read("library/notes.md")).text).toBe(before.replace("library/reading.canvas]]", "library/reading-map.canvas]]").replace("[[reading.canvas|", "[[reading-map.canvas|").replace("[[Reading map.canvas]]", "[[reading-map.canvas]]").replace("board/library/reading.", "board/library/reading-map."));
  });

  it("refuses a title no link can name, and never takes another board's file", async () => {
    await act(async () => void (await renameBoard(READING, "a|b")));
    expect(notice().text).toContain("A title needs some text");
    await act(async () => void (await renameBoard(READING, "Atlas")));
    expect(await files()).toEqual(["library/atlas-2.canvas", ATLAS]);
  });

  it("moves to a project and back out with Undo", async () => {
    await act(async () => void (await moveBoard(READING, "trip")));
    expect(await files()).toContain("projects/trip/boards/reading.canvas");
    expect(notice().text).toBe("Moved “Reading map” to Summer trip");
    await undo();
    expect(await files()).toEqual([ATLAS, READING]);
    expect(notice().text).toBe("Moved “Reading map” out of its project");
  });

  it("is copied with all that is on it, and Undo takes the copy to the trash", async () => {
    await act(async () => void (await duplicateBoard(READING)));
    const copy = "library/reading-map-copy.canvas";
    expect((await vault.board(copy)).nodes.map((n) => n.text)).toEqual(["Pack"]);
    expect(notice().text).toBe("Made “Reading map copy”");
    await undo();
    expect(await files()).toEqual([ATLAS, READING]);
  });
});

describe("the menus", () => {
  it("offer it all on a right-click of the tile", async () => {
    render(
      <>
        <BoardsHome />
        <RenameBoard />
      </>,
    );
    fireEvent.contextMenu(await screen.findByRole("button", { name: "Open Reading map" }));
    const names = within(screen.getByRole("menu", { name: "Reading map" })).getAllByRole("menuitem").map((i) => i.textContent);
    for (const name of ["Rename…", "Duplicate", "Move to project", "Move to Trash"]) expect(names.some((n) => n?.startsWith(name)), name).toBe(true);
    await choose(/^Rename…/);
    const field = screen.getByRole("textbox", { name: "Title" });
    expect((field as HTMLInputElement).value).toBe("Reading map");
    fireEvent.change(field, { target: { value: "Books" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Rename" })));
    expect(await screen.findByRole("button", { name: "Open Books" })).toBeTruthy();
  });

  it("move a board from the title of the open one", async () => {
    render(<BoardCanvas path={READING} />);
    await screen.findByLabelText(/^Whiteboard:/);
    fireEvent.click(screen.getByRole("button", { name: /^Reading map: rename/ }));
    await choose("Move to project");
    await choose("Summer trip");
    await waitFor(async () => expect(await files()).toContain("projects/trip/boards/reading.canvas"));
    // The controller kept for the old path is let go.
    expect(heldBoards()).toBe(0);
  });
});

it("the view of a renamed board goes along, also what its canvas says as it closes", () => {
  rememberView("a", { x: 1, y: 1, zoom: 1 });
  trailFollows("a", "b");
  expect(viewOf("b")).toEqual({ x: 1, y: 1, zoom: 1 });
  rememberView("a", { x: 2, y: 2, zoom: 1 });
  expect([viewOf("a"), viewOf("b")]).toEqual([undefined, { x: 2, y: 2, zoom: 1 }]);
});
