// The palette says which row is chosen to screen readers, as the arrows
// move it, keeps it while more is found, and has more to do with a row on Tab.

import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../../lib/store";
import type { FoundNotes } from "../../../lib/vault/search-types";
import { MemoryVault } from "../preview/memory-vault";
import { derive } from "../store-layout";
import { useWorkspace } from "../store";
import { initialLayout } from "../tabs";
import { field, openPalette } from "./palette/test-kit";
import { keepSearch, recentSearches } from "./palette/rows/searches";

beforeEach(async () => {
  localStorage.clear();
  const vault = new MemoryVault({
    "library/kiln.md": "---\ntitle: Kiln firing\n---\nStoneware to cone six.\n",
    "library/glaze.md": "---\ntitle: Glaze recipes\n---\nA stoneware glaze.\n",
  });
  useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
});
afterEach(() => {
  cleanup();
  useShell.setState({ paletteOpen: false, paletteQuery: "" });
});

const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
const key = (name: string, more: object = {}) => fireEvent.keyDown(field(), { key: name, ...more });
const options = () => screen.getAllByRole("option");
const chosen = () => options().find((o) => o.getAttribute("aria-selected") === "true")!;

describe("the palette", () => {
  it("takes typing at once, and gives the focus back", async () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    await openPalette();
    expect(document.activeElement).toBe(field());
    act(() => useShell.getState().setPalette(false));
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("names the chosen row as the arrows move it, round the ends", async () => {
    await openPalette();
    type("kiln");
    expect(field().getAttribute("aria-controls")).toBe(screen.getByRole("listbox").id);
    expect(field().getAttribute("aria-activedescendant")).toBe(options()[0]!.id);
    key("ArrowDown");
    expect(field().getAttribute("aria-activedescendant")).toBe(options()[1]!.id);
    key("ArrowUp");
    // A key held down stops at the end; pressed again it goes round.
    key("ArrowUp", { repeat: true });
    expect(chosen()).toBe(options()[0]);
    key("ArrowUp");
    expect(chosen()).toBe(options().at(-1));
  });

  it("starts on the page before this one, so Enter goes back to it", async () => {
    useWorkspace.getState().openPath("library/glaze.md");
    useWorkspace.getState().openPath("library/kiln.md");
    useWorkspace.setState({ recent: ["library/kiln.md", "library/glaze.md"] });
    await openPalette();
    expect(chosen().textContent).toContain("Glaze recipes");
    key("Enter");
    expect(useWorkspace.getState().place.path).toBe("library/glaze.md");
    expect(useShell.getState().paletteOpen).toBe(false);
  });

  it("finds a page by its words' first letters or with a typo", async () => {
    await openPalette();
    type("kf");
    expect(options()[0]!.textContent).toContain("Kiln firing");
    type("galze");
    expect(options()[0]!.textContent).toContain("Glaze recipes");
  });

  it("offers recent searches again, and keeps one that was run", async () => {
    keepSearch("stoneware");
    await openPalette();
    fireEvent.click(screen.getByRole("option", { name: /^stoneware/ }));
    expect(field().value).toBe("stoneware");
    type("glaze");
    key("Enter");
    expect(recentSearches()).toEqual(["glaze", "stoneware"]);
  });

  it("opens beside with Shift, in a tab with Ctrl", async () => {
    await openPalette();
    type("kiln");
    key("Enter", { shiftKey: true });
    expect(useWorkspace.getState().stack).toContain("library/kiln.md");
    act(() => useShell.getState().setPalette(true));
    type("glaze");
    const before = useWorkspace.getState().layout;
    key("Enter", { ctrlKey: true });
    expect(useWorkspace.getState().layout).not.toBe(before);
    expect(useWorkspace.getState().stack).not.toContain("library/glaze.md");
  });

  it("shows what else can be done with a row on Tab, and goes back one step at a time", async () => {
    await openPalette();
    type("kiln");
    const first = chosen().textContent;
    key("Tab");
    expect(screen.getByRole("listbox", { name: "What to do with Kiln firing" })).toBeTruthy();
    for (const back of ["Escape", "ArrowLeft", "Tab"]) {
      key(back);
      expect(chosen().textContent).toBe(first);
      expect(useShell.getState().paletteOpen).toBe(true);
      key("Tab");
    }
    key("Escape");
    key("Escape");
    expect(useShell.getState().paletteOpen).toBe(false);
  });

  it("leaves the choice alone under a mouse at rest", async () => {
    await openPalette();
    type("kiln");
    const second = options()[1]!;
    fireEvent.mouseMove(second, { clientX: 5, clientY: 5 });
    fireEvent.mouseMove(second, { clientX: 5, clientY: 5 });
    expect(chosen()).toBe(options()[0]);
    fireEvent.mouseMove(second, { clientX: 5, clientY: 6 });
    expect(chosen()).toBe(second);
  });

  it("waits for the answer rather than make a page of words that were typed fast", async () => {
    let answer!: (found: FoundNotes) => void;
    vi.spyOn(useWorkspace.getState().client!, "findNotes").mockImplementation(() => new Promise((done) => (answer = done)));
    await openPalette();
    type("cone six");
    expect(chosen().textContent).toContain("New page");
    key("Enter");
    expect(useShell.getState().paletteOpen).toBe(true);
    await act(async () => answer({ hits: [{ path: "library/kiln.md", title: "Kiln firing", icon: null, kind: "page", project: null, snippet: "Stoneware to cone six.", titleMarks: [], snippetMarks: [[13, 21]], heading: null, near: false }], meant: null, more: false }));
    expect(useWorkspace.getState().place.path).toBe("library/kiln.md");
  });
});

describe("the keys after something was chosen", () => {
  const sidebar = (inside: string) => {
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as never);
    const around = document.createElement("div");
    around.innerHTML = `<nav aria-label="Sidebar">${inside}</nav><section class="kasten-pane is-focused"><div data-scroll-root=""><div class="kasten-page-main"></div></div></section>`;
    document.body.append(around);
    around.querySelector<HTMLElement>("nav > *")!.focus();
    return around;
  };
  const frame = () => act(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

  it("go to the page that was opened, not back to the sidebar", async () => {
    const around = sidebar('<div role="tree" tabindex="0"></div>');
    await openPalette();
    type("kiln");
    key("Enter");
    await frame();
    expect(document.activeElement).toBe(around.querySelector(".kasten-page-main"));
    around.remove();
  });

  it("go back to the sidebar when nothing was opened", async () => {
    const around = sidebar('<div role="tree" tabindex="0"></div>');
    await openPalette();
    act(() => useShell.getState().setPalette(false));
    await frame();
    expect(document.activeElement).toBe(around.querySelector('[role="tree"]'));
    around.remove();
  });
});
