import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { useShell } from "../../lib/store";
import { AppShell } from "../../shell/AppShell";
import { loadPalette } from "../workspace/overlays/palette/PaletteHost";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { searchLibrary, showTag } from "./request";

const SEED = {
  "library/a.md": "---\ntitle: Spark\ntags: [idea]\n---\nA bright idea.\n",
  "library/b.md": "---\ntitle: Plain\n---\nNothing tagged.\n",
};

// Fetched while the window rests; here at once.
beforeAll(async () => void (await loadPalette()));
beforeEach(() => {
  localStorage.clear();
  useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), stack: [], stackOpen: false, recent: ["library/b.md"], toasts: [] });
  useShell.setState({ sidebarOpen: true, paletteOpen: false, gallery: null });
});
afterEach(cleanup);

describe("searching everything", () => {
  it("finds a tag in the palette and opens its database", async () => {
    render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
    await screen.findByRole("navigation", { name: "Sidebar" });
    act(() => useShell.getState().setPalette(true));
    const dialog = await screen.findByRole("dialog", { name: "Search and commands" });
    fireEvent.change(within(dialog).getByRole("combobox", { name: "Search" }), { target: { value: "#ide" } });
    // The rows load after the field.
    await within(dialog).findByRole("listbox", {}, { timeout: 40_000 });
    const options = within(dialog).getAllByRole("option");
    expect(options[0]!.textContent).toContain("#idea");
    await act(async () => fireEvent.keyDown(within(dialog).getByRole("combobox", { name: "Search" }), { key: "Enter" }));
    // The database's code loads when first opened; give it time on a busy machine.
    // (The old view stays until the new one's code is there; the first time, the test's compiler builds it.)
    const notes = await screen.findByRole("grid", { name: "Notes tagged #idea" }, { timeout: 40_000 });
    expect(within(notes).getByText("Spark")).toBeTruthy();
    expect(within(notes).queryByText("Plain")).toBeNull();
  }, 60_000);

  it("shows a tag's cards in the Card Library", async () => {
    render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
    await screen.findByRole("navigation", { name: "Sidebar" });
    await act(async () => showTag("idea"));
    const cards = await screen.findByRole("listbox", { name: "Cards" }, { timeout: 40_000 });
    await expect.poll(() => within(cards).queryByText("Plain")).toBeNull();
    expect(within(cards).getByText("Spark")).toBeTruthy();
  }, 60_000);

  it("Ctrl+Shift+F opens Search with its field ready, and again with its words kept", async () => {
    render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
    await screen.findByRole("navigation", { name: "Sidebar" });
    await act(async () => fireEvent.keyDown(window, { key: "F", ctrlKey: true, shiftKey: true }));
    const field = await screen.findByRole<HTMLInputElement>("combobox", { name: "Search everything" }, { timeout: 40_000 });
    await expect.poll(() => document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "bright" } });
    expect(await screen.findByRole("row", { name: /Spark/ })).toBeTruthy();
    act(() => useWorkspace.getState().openTab({ view: "home" }));
    act(() => searchLibrary());
    expect(useWorkspace.getState().place.view).toBe("search");
    expect((await screen.findByRole<HTMLInputElement>("combobox", { name: "Search everything" })).value).toBe("bright");
    act(() => searchLibrary("nothing"));
    await expect.poll(() => screen.getByRole<HTMLInputElement>("combobox", { name: "Search everything" }).value).toBe("nothing");
  }, 60_000);
});
