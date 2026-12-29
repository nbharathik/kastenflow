import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { usePlaceRequests } from "../../workspace/place-requests";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { BoardContext } from "./context";
import SectionsPanel from "./SectionsPanel";
import { BoardController } from "./state/controller";

const PATH = "library/map.canvas";

afterEach(() => {
  cleanup();
  usePlaceRequests.setState({ board: null });
});

async function show(nodes: unknown[]) {
  const vault = new MemoryVault({ [PATH]: JSON.stringify({ nodes, edges: [] }) });
  const board = new BoardController(PATH, await vault.board(PATH), { client: vault, notes: () => [], toast: vi.fn(), open: vi.fn(), create: async () => null, trash: async () => {}, enter: vi.fn(), title: () => "Map" });
  render(
    <BoardContext.Provider value={board}>
      <SectionsPanel pane="p1" path={PATH} />
    </BoardContext.Provider>,
  );
}

it("lists the board's sections, and a click goes to one", async () => {
  await show([
    { id: "s", type: "group", label: "Ideas", x: 0, y: 0, width: 600, height: 400 },
    { id: "a", type: "text", text: "One", x: 40, y: 60, width: 200, height: 100 },
    { id: "b", type: "text", text: "Out", x: 900, y: 60, width: 200, height: 100 },
  ]);
  expect(screen.getByText("1 thing in no section")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Ideas, 1 thing" }));
  expect(usePlaceRequests.getState().board).toMatchObject({ path: PATH, node: "s" });
});

it("says how to make a section when there is none", async () => {
  await show([]);
  expect(screen.getByText(/Sections you make on this board/)).toBeTruthy();
});
