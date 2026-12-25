import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { useBoards } from "../../features/boards/store";
import { NOTE_DRAG } from "../../features/workspace/drag";
import { usePrefs } from "../../features/workspace/prefs";
import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { derive } from "../../features/workspace/store-layout";
import { loadPalette } from "../../features/workspace/overlays/palette/PaletteHost";
import { useWorkspace } from "../../features/workspace/store";
import { initialLayout } from "../../features/workspace/tabs";
import { undoLast } from "../../features/workspace/undo";
import { useShell } from "../../lib/store";
import { AppShell } from "../AppShell";
import { choose, click, noRow, row, unfold } from "./test-tree";
import { forgetTree } from "./tree-state";

const BOARD = "projects/demo/boards/plan.canvas";
const SEED = {
  "projects/demo/_project.md": "---\ntitle: Demo project\ntype: project\n---\nThe project.\n",
  "projects/demo/pages/roadmap.md": "---\ntitle: Roadmap\n---\nSoon.\n",
  [BOARD]: JSON.stringify({ nodes: [], edges: [], "x-kasten": { title: "Launch plan" } }),
};

let vault: MemoryVault;

// The palette and the boards view load when first shown; their module-load latency is separate from what is asserted below.
beforeAll(async () => {
  await loadPalette();
  await import("../../features/boards/BoardsHome");
}, 60_000);

/** A DataTransfer good enough for dragstart in jsdom. */
function transfer() {
  const data = new Map<string, string>();
  return { data, types: [] as string[], effectAllowed: "", setData: (type: string, value: string) => void data.set(type, value), getData: (type: string) => data.get(type) ?? "" };
}

async function renderShell() {
  render(<AppShell connect={async () => ({ client: vault })} />);
  await screen.findByRole("treeitem", { name: "Demo project" });
}

beforeEach(() => {
  localStorage.clear();
  forgetTree();
  vault = new MemoryVault(SEED);
  usePrefs.setState({ favourites: [] });
  useBoards.setState({ list: [], loaded: false });
  useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  useShell.setState({ sidebarOpen: true, focusMode: false, paletteOpen: false, panels: [] });
});
afterEach(cleanup);

describe("whiteboards in the sidebar", () => {
  it("lists a project's boards under it and opens one in a tab named after it", async () => {
    await renderShell();
    await unfold("Demo project");
    await screen.findByRole("treeitem", { name: "Launch plan" });
    await click("Launch plan");
    expect(row("Launch plan").getAttribute("aria-current")).toBe("page");
    expect(useWorkspace.getState().place).toEqual({ view: "boards", path: BOARD });
    expect(await screen.findByRole("tab", { name: "Launch plan" })).toBeTruthy();
    // The top bar says where the board lives, and stars it.
    const crumbs = screen.getByRole("navigation", { name: "Where you are" });
    expect(crumbs.textContent).toMatch(/Whiteboards\/.*Demo project\/Launch plan$/);
    fireEvent.click(screen.getByRole("button", { name: "Add to Favourites" }));
    expect(usePrefs.getState().favourites).toEqual([BOARD]);
    fireEvent.click(within(crumbs).getByRole("button", { name: "Whiteboards" }));
    expect(useWorkspace.getState().place).toEqual({ view: "boards" });
  });

  it("shows favourite boards under Favourites", async () => {
    usePrefs.setState({ favourites: [BOARD] });
    await renderShell();
    await waitFor(() => expect(row("Launch plan", "Favourites")).toBeTruthy());
    await choose("Launch plan", "Remove from Favourites");
    expect(noRow("Launch plan")).toBe(true);
  });

  it("drags pages and boards as notes, for dropping on a board", async () => {
    await renderShell();
    await unfold("Demo project");
    await screen.findByRole("treeitem", { name: "Launch plan" });
    const pageDrag = transfer();
    fireEvent.dragStart(row("Roadmap"), { dataTransfer: pageDrag });
    expect(pageDrag.data.get(NOTE_DRAG)).toBe("projects/demo/pages/roadmap.md");
    const boardDrag = transfer();
    fireEvent.dragStart(row("Launch plan"), { dataTransfer: boardDrag });
    expect(boardDrag.data.get(NOTE_DRAG)).toBe(BOARD);
  });

  it("cannot be picked with the pages, and goes to the trash from its menu", async () => {
    await renderShell();
    await unfold("Demo project");
    await waitFor(() => expect(row("Launch plan").hasAttribute("aria-selected")).toBe(false));
    await choose("Launch plan", "Move to Trash");
    await waitFor(async () => expect((await vault.listTrash()).map((t) => t.original)).toContain(BOARD));
  });

  it("renames a board in its row, and moves it to another project, each with its Undo", async () => {
    vault = new MemoryVault({ ...SEED, "projects/other/_project.md": "---\ntitle: Other\ntype: project\n---\n" });
    await renderShell();
    await unfold("Demo project");
    await screen.findByRole("treeitem", { name: "Launch plan" });
    await choose("Launch plan", /^Rename/);
    const field = screen.getByRole<HTMLInputElement>("textbox", { name: "New title for Launch plan" });
    expect(field.value).toBe("Launch plan");
    fireEvent.change(field, { target: { value: "Start" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await screen.findByRole("treeitem", { name: "Start" });
    await choose("Start", "Move to project");
    await act(async () => void fireEvent.click(screen.getByRole("menuitem", { name: "Other" })));
    const at = async () => (await vault.boards()).map((b) => `${b.project}: ${b.title}`);
    await waitFor(async () => expect(await at()).toEqual(["other: Start"]));
    await act(undoLast);
    await act(undoLast);
    expect(await at()).toEqual(["demo: Launch plan"]);
  });

  it("finds boards in the palette, recent ones first, and starts new ones", async () => {
    await renderShell();
    await act(async () => useBoards.getState().load());
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    // The palette's code loads when it is first opened.
    const search = await screen.findByRole("combobox", { name: "Search" });
    fireEvent.change(search, { target: { value: "launch" } });
    const results = await screen.findByRole("listbox", { name: "Results" });
    const row = results.querySelector('[aria-selected="true"]');
    expect(row?.textContent).toContain("Launch plan");
    expect(row?.textContent).toContain("Whiteboard, in Demo project");
    await act(async () => fireEvent.keyDown(search, { key: "Enter" }));
    expect(useWorkspace.getState().place).toEqual({ view: "boards", path: BOARD });

    // Opened once, it is among the recent places as soon as something else is open.
    act(() => useWorkspace.getState().go({ view: "home" }));
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect((await screen.findByRole("listbox", { name: "Results" })).textContent).toContain("Launch plan");
    const again = screen.getByRole("combobox", { name: "Search" });
    fireEvent.change(again, { target: { value: "new whiteboard" } });
    await act(async () => fireEvent.keyDown(again, { key: "Enter" }));
    expect(useWorkspace.getState().place).toEqual({ view: "boards" });
    expect(await screen.findByRole("form", { name: "New whiteboard" })).toBeTruthy();
  });

  it("shows a board opened lately on Home, with the pages to jump back to", async () => {
    await renderShell();
    await act(async () => useBoards.getState().load());
    await act(async () => useWorkspace.getState().openPath(BOARD));
    await act(async () => useWorkspace.getState().go({ view: "home" }));
    const jump = await screen.findByRole("region", { name: "Recent" });
    const tile = within(jump).getByRole("button", { name: /Launch plan/ });
    expect(tile.textContent).toContain("Whiteboard");
    await act(async () => fireEvent.click(tile));
    expect(useWorkspace.getState().place).toEqual({ view: "boards", path: BOARD });
  });

  it("starts a whiteboard in a project from its menu", async () => {
    await renderShell();
    await choose("Demo project", "New whiteboard here");
    expect(useWorkspace.getState().place).toEqual({ view: "boards" });
    const form = await screen.findByRole("form", { name: "New whiteboard" });
    expect((within(form).getByRole("combobox", { name: "Project" }) as HTMLSelectElement).value).toBe("demo");
  });

  it("opens a board beside the page when asked for the side stack", async () => {
    await renderShell();
    await act(async () => useWorkspace.getState().openPath(BOARD, "stack"));
    const state = useWorkspace.getState();
    expect(state.stack).toEqual([]);
    expect(state.layout.panes).toHaveLength(2);
    expect(state.place).toEqual({ view: "boards", path: BOARD });
  });
});
