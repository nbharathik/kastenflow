// The switch "Hide from AI": its words for each state, what a click writes, its Undo, and the mark in the sidebar.

import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppShell } from "../../shell/AppShell";
import { forgetTree } from "../../shell/sidebar/tree-state";
import { row, click } from "../../shell/sidebar/test-tree";
import { useShell } from "../../lib/store";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { undoLast } from "../workspace/undo";
import { loadHidden, useHiddenStore, watchHidden } from "./store";
import { hiddenItem, switchFor } from "./switch";

const note = (id: string, extra = "") => `---\nid: ${id}\ntitle: ${id}\n${extra}---\nText.\n`;
const PROJECT = "projects/trip/_project.md";
const PLAN = "projects/trip/plan.md";
const FILES = {
  [PROJECT]: note("Trip", "type: project\n"),
  [PLAN]: note("Plan"),
  "library/top.md": note("Top"),
  "library/sub.md": note("Sub", "parent: Top\n"),
  "Areas/work.md": note("Work"),
};

let vault: MemoryVault;
const toast = vi.fn();
const real = useWorkspace.getState().toast;

async function open() {
  vault = new MemoryVault(FILES);
  useWorkspace.setState({ client: vault, notes: await vault.list(), toasts: [] });
  watchHidden();
  await loadHidden();
}
const press = async (path: string, name: string) => {
  hiddenItem(path, name).onSelect();
  await vi.waitFor(() => expect(toast).toHaveBeenCalled());
};
const choices = async () => (await vault.hiddenFromAi()).choices;
const lastWords = () => useWorkspace.getState().toasts.at(-1)?.text;

beforeEach(() => {
  localStorage.clear();
  toast.mockReset();
  toast.mockImplementation(real);
  useWorkspace.setState({ client: null, toast, toasts: [] });
});
afterEach(() => {
  cleanup();
  useWorkspace.setState({ client: null, notes: [], toast: real, toasts: [] });
});

describe("the row's words and what it writes", () => {
  it("shown: Hide from AI, and back to no choice at all", async () => {
    await open();
    expect(switchFor("library/top.md")).toEqual({ label: "Hide from AI", choice: true });
    await press("library/top.md", "Top");
    expect(lastWords()).toBe("Hidden from AI: “Top”");
    expect(switchFor("library/top.md")).toEqual({ label: "Show to AI", choice: null });
    toast.mockClear();
    await press("library/top.md", "Top");
    expect(lastWords()).toBe("AI can see “Top” again");
    expect(await choices()).toEqual({});
  });

  it("hidden by what it is in: says by what, and offers to show it anyway; hiding it again forgets the choice", async () => {
    await open();
    await vault.setHiddenFromAi(PROJECT, true);
    await vault.setHiddenFromAi("library/top.md", true);
    await vault.setHiddenFromAi("Areas", true);
    await loadHidden();
    expect(switchFor(PLAN)).toEqual({ label: "Show to AI anyway", hint: "Hidden by its project", choice: false });
    expect(switchFor("library/sub.md").hint).toBe("Hidden by the page it is in");
    expect(switchFor("Areas/work.md").hint).toBe("Hidden by its folder");
    // The things that hide them are hidden by their own choice.
    expect(switchFor(PROJECT)).toEqual({ label: "Show to AI", choice: null });
    expect(switchFor("Areas")).toEqual({ label: "Show to AI", choice: null });
    await press(PLAN, "Plan");
    expect((await choices())[PLAN]).toBe(false);
    expect(switchFor(PLAN)).toEqual({ label: "Hide from AI", choice: null });
    toast.mockClear();
    await press(PLAN, "Plan");
    expect(PLAN in (await choices())).toBe(false);
    expect((await vault.hiddenFromAi()).paths).toContain(PLAN);
  });

  it("hiding a project says what in it stays shown", async () => {
    await open();
    await vault.setHiddenFromAi(PLAN, false);
    await press(PROJECT, "Trip");
    expect(lastWords()).toBe("Hidden from AI: “Trip”. 1 thing in it has its own choice and stays shown");
  });

  it("Undo puts back the choice there was, a no as well as none", async () => {
    await open();
    await vault.setHiddenFromAi(PLAN, false);
    await loadHidden();
    await press(PLAN, "Plan");
    expect((await choices())[PLAN]).toBe(true);
    await undoLast();
    expect((await choices())[PLAN]).toBe(false);
  });

  it("Undo leaves alone what was chosen since", async () => {
    await open();
    await press("library/top.md", "Top");
    await vault.setHiddenFromAi("library/top.md", null);
    await loadHidden();
    await undoLast();
    expect(lastWords()).toContain("Not undone, because it changed since");
  });

  it("a change that fails is said, and no success", async () => {
    await open();
    vi.spyOn(vault, "setHiddenFromAi").mockRejectedValue(new Error("The file is held open"));
    await press("library/top.md", "Top");
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith("The file is held open", "failed");
  });
});

describe("the mark in the sidebar", () => {
  it("stands on what is hidden, a folder too, with one call for the whole tree", async () => {
    forgetTree();
    useWorkspace.setState({ ready: false, notes: [], ...derive(initialLayout()), stack: [], stackOpen: false, recent: [] });
    useShell.setState({ sidebarOpen: true, focusMode: false, paletteOpen: false, shortcutsOpen: false, panels: [], sourceOpen: false });
    useHiddenStore.setState(useHiddenStore.getInitialState());
    vault = new MemoryVault(FILES);
    await vault.setHiddenFromAi(PROJECT, true);
    await vault.setHiddenFromAi("Areas", true);
    const asked = vi.spyOn(vault, "hiddenFromAi");
    render(<AppShell connect={async () => ({ client: vault })} />);
    const trip = await screen.findByRole("treeitem", { name: "Trip" });
    const mark = await within(trip).findByRole("img", { name: "Hidden from AI" });
    expect(mark.title).toBe("Hidden from AI");
    expect(trip.getAttribute("aria-description")).toBe("Hidden from AI");
    expect(within(row("Areas")).getByRole("img", { name: "Hidden from AI" })).toBeTruthy();
    expect(within(row("Top")).queryByRole("img", { name: "Hidden from AI" })).toBeNull();
    await click("Areas");
    expect(within(row("Work")).getByRole("img", { name: "Hidden from AI" })).toBeTruthy();
    expect(asked.mock.calls.length).toBeLessThanOrEqual(2);
    // It goes as soon as the project is shown again.
    await act(async () => {
      hiddenItem(PROJECT, "Trip").onSelect();
      await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    });
    expect(within(row("Trip")).queryByRole("img", { name: "Hidden from AI" })).toBeNull();
  });
});
