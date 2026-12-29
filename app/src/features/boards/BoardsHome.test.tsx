import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { usePeek } from "../peek/store";
import { usePrefs } from "../workspace/prefs";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { BoardsHome } from "./BoardsHome";
import { useBoards } from "./store";

const board = (title: string, nodes: object[] = []) => JSON.stringify({ nodes, edges: [], "x-kasten": { title } });
const SEED = {
  "projects/trip/_project.md": "---\ntitle: Summer trip\ntype: project\n---\nPlans.\n",
  "projects/trip/boards/route.canvas": board("Route ideas", [{ id: "a", type: "text", text: "Hilltown", x: 0, y: 0, width: 260, height: 120 }]),
  "library/reading.canvas": board("Reading map"),
};

async function open(seed: Record<string, string> = SEED) {
  const vault = new MemoryVault(seed);
  useWorkspace.setState({ place: { view: "boards" }, toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  render(<BoardsHome />);
  return vault;
}

beforeEach(() => {
  localStorage.clear();
  usePrefs.setState({ favourites: [] });
  useBoards.setState({ list: [], loaded: false, creating: false, onlyProject: null });
});
afterEach(cleanup);

describe("Whiteboards", () => {
  it("shows every board by project, with how much is on it", async () => {
    await open();
    const trip = await screen.findByRole("rowgroup", { name: "Summer trip" });
    expect(within(trip).getByRole("row", { name: /^Route ideas/ }).textContent).toContain("1 thing");
    const loose = screen.getByRole("rowgroup", { name: "Not in a project" });
    expect(within(loose).getByRole("row", { name: /^Reading map/ })).toBeTruthy();
  });

  it("opens a board, and stars it for the sidebar from its menu", async () => {
    await open();
    await act(async () => fireEvent.click(await screen.findByRole("row", { name: /^Reading map/ })));
    expect(useWorkspace.getState().place).toEqual({ view: "boards", path: "library/reading.canvas" });
    fireEvent.click(screen.getByRole("button", { name: "More for Reading map" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Add to Favourites/ }));
    expect(usePrefs.getState().favourites).toEqual(["library/reading.canvas"]);
  });

  it("is one Tab stop, where the arrows, Enter, Space, C, / and Del work as in every gallery", async () => {
    await open();
    await screen.findByRole("row", { name: /^Reading map/ });
    const list = screen.getByRole("grid", { name: "Whiteboards" });
    list.focus();
    const press = (key: string) => act(async () => void fireEvent.keyDown(document.activeElement ?? document.body, { key }));
    const current = () => document.getElementById(list.getAttribute("aria-activedescendant") ?? "")?.dataset.row;
    await press("ArrowDown");
    expect(current()).toBe("projects/trip/boards/route.canvas");
    await press("ArrowDown");
    expect(current()).toBe("library/reading.canvas");
    await press(" ");
    expect(usePeek.getState().peek).toEqual({ path: "library/reading.canvas", mode: "side" });
    await press("Escape");
    expect(usePeek.getState().peek).toBeNull();
    await press("/");
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Find a whiteboard" }));
    list.focus();
    await press("Enter");
    expect(useWorkspace.getState().place).toEqual({ view: "boards", path: "library/reading.canvas" });
    await press("c");
    expect(document.activeElement).toBe(within(screen.getByRole("form", { name: "New whiteboard" })).getByRole("textbox", { name: "Title" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    list.focus();
    await press("Delete");
    await expect.poll(() => screen.queryByRole("row", { name: /^Reading map/ })).toBeNull();
  });

  it("narrows the boards by title", async () => {
    await open();
    await screen.findByRole("row", { name: /^Route ideas/ });
    fireEvent.change(screen.getByRole("combobox", { name: "Find a whiteboard" }), { target: { value: "read" } });
    expect(screen.queryByRole("row", { name: /^Route ideas/ })).toBeNull();
    expect(screen.getByRole("row", { name: /^Reading map/ })).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Find a whiteboard" }), { target: { value: "zzz" } });
    expect(screen.getByText("No whiteboard is called “zzz”.")).toBeTruthy();
  });

  it("shows only one project's boards when a project's home asks, until told to show them all", async () => {
    useBoards.setState({ onlyProject: "trip" });
    await open();
    await screen.findByRole("row", { name: /^Route ideas/ });
    expect(screen.queryByRole("row", { name: /^Reading map/ })).toBeNull();
    expect(screen.getByText("Only the boards of Summer trip.")).toBeTruthy();
    // The view took the request: it is not asked again on the next visit.
    expect(useBoards.getState().onlyProject).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show every project" }));
    expect(screen.getByRole("row", { name: /^Reading map/ })).toBeTruthy();
    expect(screen.queryByText(/Only the boards of/)).toBeNull();
  });

  it("makes a new board in a project and opens it", async () => {
    const vault = await open();
    fireEvent.click(await screen.findByRole("button", { name: "New whiteboard" }));
    const form = screen.getByRole("form", { name: "New whiteboard" });
    fireEvent.change(within(form).getByRole("textbox", { name: "Title" }), { target: { value: "Food map" } });
    fireEvent.change(within(form).getByRole("combobox", { name: "Project" }), { target: { value: "trip" } });
    await act(async () => fireEvent.click(within(form).getByRole("button", { name: "Create" })));
    expect(useWorkspace.getState().place).toEqual({ view: "boards", path: "projects/trip/boards/food-map.canvas" });
    expect((await vault.boards()).map((b) => b.title)).toContain("Food map");
    expect(useBoards.getState().list.map((b) => b.title)).toContain("Food map");
  });

  it("starts a board from a template, which names it when nobody else does", async () => {
    const vault = await open();
    const kept = await vault.saveBoardTemplate("library/reading.canvas", "My map");
    expect((await vault.boards()).map((b) => b.path)).not.toContain(kept);
    fireEvent.click(await screen.findByRole("button", { name: "New whiteboard" }));
    expect(await screen.findByRole("radio", { name: "My map" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "SWOT" }));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Create" })));
    expect(useWorkspace.getState().place).toEqual({ view: "boards", path: "library/swot.canvas" });
    expect((await vault.board("library/swot.canvas")).nodes.filter((n) => n.kind === "group").map((n) => n.label)).toEqual(["Strengths", "Weaknesses", "Opportunities", "Threats"]);
  });

  it("invites you to make the first one", async () => {
    await open({ "library/welcome.md": "---\ntitle: Welcome\n---\nHi\n" });
    expect(await screen.findByText(/^No whiteboards yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Make your first whiteboard" }));
    expect(screen.getByRole("form", { name: "New whiteboard" })).toBeTruthy();
  });

  it("moves a board to the trash, and Undo brings it back", async () => {
    const vault = await open();
    await screen.findByRole("row", { name: /^Reading map/ });
    await act(async () => useWorkspace.getState().trash("library/reading.canvas"));
    expect((await vault.boards()).map((b) => b.title)).toEqual(["Route ideas"]);
    await expect.poll(() => screen.queryByRole("row", { name: /^Reading map/ })).toBeNull();
    const toast = useWorkspace.getState().toasts.at(-1)!;
    expect(toast.text).toBe("Moved “Reading map” to the trash");
    await act(async () => toast.action!.run());
    await expect.poll(async () => (await vault.boards()).map((b) => b.title)).toContain("Reading map");
    expect(await screen.findByRole("row", { name: /^Reading map/ })).toBeTruthy();
    expect(useWorkspace.getState().toasts.at(-1)!.text).toBe("Restored “Reading map”");
  });
});
