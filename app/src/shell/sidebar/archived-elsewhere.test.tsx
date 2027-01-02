import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { loadPalette } from "../../features/workspace/overlays/palette/PaletteHost";
import { loadNotePage } from "../../features/workspace/page/LazyNotePage";

import { usePrefs } from "../../features/workspace/prefs";
import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { useWorkspace } from "../../features/workspace/store";
import { ARCHIVED, freshWindow, GAMMA, order, renderShell, SEED } from "./test-shell";
import { choose, row } from "./test-tree";

let vault: MemoryVault;

beforeAll(async () => { await loadNotePage(); await loadPalette(); }, 60_000);

beforeEach(() => {
  freshWindow();
  vault = new MemoryVault(ARCHIVED);
});
afterEach(cleanup);

describe("an archived project beyond the sidebar", () => {
  it("says so on its page, which unarchives it", async () => {
    await renderShell(vault);
    await act(async () => useWorkspace.getState().openPath(GAMMA));
    const banner = await screen.findByRole("note", { name: "Archived project" }, { timeout: 20_000 });
    expect(banner.textContent).toContain("This project is archived");
    // In the sidebar the folded group is marked, and stays folded.
    expect(row("Archived (1)").getAttribute("aria-expanded")).toBe("false");
    expect(row("Archived (1)").getAttribute("aria-current")).toBe("location");
    await act(async () => fireEvent.click(within(banner).getByRole("button", { name: "Unarchive" })));
    expect((await vault.read(GAMMA)).text).toBe(SEED[GAMMA]);
    expect(screen.queryByRole("note", { name: "Archived project" })).toBeNull();
    expect(order()).toEqual(["alpha", "beta", "gamma"]);
  });

  it("archived while on screen, its page says so at once and the group stays folded", async () => {
    vault = new MemoryVault(SEED);
    await renderShell(vault);
    await act(async () => useWorkspace.getState().openPath("projects/beta/_project.md"));
    await screen.findByRole("textbox", { name: "Page title" }, { timeout: 20_000 });
    await choose("Beta", /Archive project/);
    expect(await screen.findByRole("note", { name: "Archived project" })).toBeTruthy();
    expect((await vault.read("projects/beta/_project.md")).text).toContain("props:\n  archived: true\n");
    expect(row("Archived (1)").getAttribute("aria-expanded")).toBe("false");
  });

  it("stays in search, and off Home, which has the pinned projects first", async () => {
    usePrefs.setState({ pinnedProjects: ["beta"], homeSections: ["projects", "recent"] });
    await renderShell(vault);
    const home = await within(screen.getByRole("region", { name: "Pane" })).findByRole("region", { name: "Projects" });
    const rows = [...home.querySelectorAll(".kasten-part-row-text")].map((name) => name.textContent);
    expect(rows).toEqual(["Beta", "Alpha"]);

    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    // The palette's code loads on first use.
    fireEvent.change(await screen.findByRole("combobox", { name: "Search" }, { timeout: 20_000 }), { target: { value: "gamma" } });
    const found = (await screen.findByRole("listbox", { name: "Results" })).querySelector('[aria-selected="true"]');
    expect(found?.textContent).toContain("Gamma");
    expect(found?.textContent).toContain("Archived project");
  });
});
