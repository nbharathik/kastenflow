import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { derive } from "../../features/workspace/store-layout";
import { useWorkspace } from "../../features/workspace/store";
import { initialLayout } from "../../features/workspace/tabs";
import { useShell } from "../../lib/store";
import { AppShell } from "../AppShell";
import { click, noRow, row, section, titles } from "./test-tree";
import { forgetTree } from "./tree-state";

// An Obsidian vault opened as it is: notes at the top and in folders.
const OBSIDIAN = {
  ".obsidian/app.json": "{}",
  "Welcome.md": "Start here.\n",
  "Areas/Work.md": "Plans.\n",
  "Areas/Health/Sleep.md": "Eight hours.\n",
  "Daily/2026-09-25.md": "A day.\n",
};

beforeEach(() => {
  localStorage.clear();
  forgetTree();
  useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  useShell.setState({ sidebarOpen: true, focusMode: false, paletteOpen: false, shortcutsOpen: false, panels: [], sourceOpen: false });
});
afterEach(cleanup);

describe("Folders in the sidebar", () => {
  it("shows another app's folders as folders, and opens a note from one", async () => {
    const vault = new MemoryVault(OBSIDIAN);
    render(<AppShell connect={async () => ({ client: vault })} />);
    await screen.findByRole("treeitem", { name: "Areas" });
    // Pages keeps the notes at the top of the vault; folders keep theirs.
    expect(titles("Pages")).toEqual(["Welcome"]);
    expect(row("Areas").getAttribute("aria-expanded")).toBe("false");
    expect(row("Areas").textContent).toContain("2");
    await click("Areas");
    await click("Health");
    await click("Sleep");
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "Areas/Health/Sleep.md" });
    expect(row("Daily", "Folders")).toBeTruthy();
  });

  it("stays away when every note is in Kasten's own folders", async () => {
    const vault = new MemoryVault({ "library/plan.md": "---\ntitle: Plan\n---\nA plan.\n" });
    render(<AppShell connect={async () => ({ client: vault })} />);
    await screen.findByRole("treeitem", { name: "Plan" });
    expect(section("Pages")).toBeTruthy();
    expect(noRow("Folders")).toBe(true);
  });
});
