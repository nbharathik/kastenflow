// Nothing typed right after Ctrl+K goes into the page: the field is there
// before the rest of the palette has loaded, and the keys wait in it.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../../preview/memory-vault";

const MINUTE = 60_000;

async function setUp() {
  vi.resetModules();
  localStorage.clear();
  const [{ useShell }, { useWorkspace }, { derive }, { initialLayout }, host] = await Promise.all([
    import("../../../../lib/store"),
    import("../../store"),
    import("../../store-layout"),
    import("../../tabs"),
    import("./PaletteHost"),
  ]);
  const vault = new MemoryVault({
    "library/kiln.md": "---\ntitle: Kiln firing\n---\nStoneware.\n",
    "library/glaze.md": "---\ntitle: Glaze recipes\n---\nA glaze.\n",
  });
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
  const page = document.createElement("textarea");
  document.body.append(page);
  page.focus();
  render(<host.PaletteHost />);
  act(() => useShell.getState().setPalette(true));
  return { useShell, useWorkspace, page };
}

const field = () => screen.getByRole<HTMLInputElement>("combobox", { name: "Search" });
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
const press = (key: string, more: object = {}) => fireEvent.keyDown(field(), { key, ...more });

describe("the field of Ctrl+K before the rest has loaded", () => {
  beforeEach(() => vi.doUnmock("../Palette"));
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  it("has the focus at once, and does what was typed once the rows are there", async () => {
    const { useShell, useWorkspace, page } = await setUp();
    expect(screen.queryByRole("listbox")).toBeNull();
    expect(document.activeElement).toBe(field());
    type("glaze");
    press("Enter");
    // Too late for the Enter before it.
    type("glaze and more");
    await waitFor(() => expect(useWorkspace.getState().place.path).toBe("library/glaze.md"), { timeout: MINUTE });
    expect(useShell.getState().paletteOpen).toBe(false);
    // Back on what had it, the focus only waits there: the page that opens may take it.
    await waitFor(() => expect(page.hasAttribute("data-focus-rests")).toBe(true));
    page.blur();
    expect(page.hasAttribute("data-focus-rests")).toBe(false);
  }, MINUTE);

  it("does the arrows held in order, and forgets them when words follow", async () => {
    await setUp();
    press("ArrowDown");
    type("kiln");
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowUp");
    await waitFor(() => expect(screen.getAllByRole("option")[1]!.getAttribute("aria-selected")).toBe("true"), { timeout: MINUTE });
  }, MINUTE);

  it("leaves Enter to an input method while it composes", async () => {
    const { useShell } = await setUp();
    type("glaze");
    press("Enter", { isComposing: true });
    await screen.findByRole("listbox", {}, { timeout: MINUTE });
    expect(useShell.getState().paletteOpen).toBe(true);
  }, MINUTE);

  it("closes on Escape and drops what was held", async () => {
    const { useShell, useWorkspace, page } = await setUp();
    type("glaze");
    press("Enter");
    press("Escape");
    expect(useShell.getState().paletteOpen).toBe(false);
    expect(document.activeElement).toBe(page);
    await import("../Palette");
    expect(useWorkspace.getState().place.path).toBeUndefined();
  }, MINUTE);

  it("says so when the rest cannot be loaded, and gives the focus back", async () => {
    vi.doMock("../Palette", () => {
      throw new Error("gone");
    });
    const { useShell, useWorkspace, page } = await setUp();
    type("glaze");
    await waitFor(() => expect(useShell.getState().paletteOpen).toBe(false), { timeout: MINUTE });
    expect(document.activeElement).toBe(page);
    expect(page.value).toBe("");
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual(["Search could not be opened"]);
  }, MINUTE);
});
