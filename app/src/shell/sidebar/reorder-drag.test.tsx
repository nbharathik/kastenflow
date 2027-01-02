// Putting sub-pages in order from the sidebar: drag a page onto the top or
// bottom edge of a sibling, or press Alt+Up / Alt+Down on a focused row.

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { useWorkspace } from "../../features/workspace/store";
import { dragAt, freshWindow, line, place, renderShell, SEED, transfer } from "./test-shell";
import { key, press, row, tree, unfold } from "./test-tree";

const VAULT = {
  ...SEED,
  "library/route.md": "---\nid: R\ntitle: Route\n---\nThe way there.\n",
  "library/apple.md": "---\nid: A\ntitle: Apple\nparent: R\n---\n",
  "library/banana.md": "---\nid: B\ntitle: Banana\nparent: R\n---\n",
  "library/cherry.md": "---\nid: C\ntitle: Cherry\nparent: R\n---\n",
};

let vault: MemoryVault;

beforeEach(() => {
  freshWindow();
  vault = new MemoryVault(VAULT);
});
afterEach(cleanup);

/** What is listed inside Route, the one row that is open: a project once a page was put inside it. */
const titles = () => [...tree().querySelectorAll('[aria-level="3"] [data-row-title]')].map((el) => el.textContent);
const routeText = async () => (await vault.read("library/route.md")).text;

async function openRoute() {
  await renderShell(vault);
  await unfold("Route");
}

/** Puts the keys on a sub-page of Route. */
async function standOn(title: string) {
  while (row(title).dataset.current === undefined) await key("ArrowDown");
}

describe("sub-page order in the sidebar", () => {
  it("lists sub-pages alphabetically until an order is stored", async () => {
    await openRoute();
    expect(titles()).toEqual(["Apple", "Banana", "Cherry"]);
  });

  it("puts a page before a sibling when dropped on its top edge, with Undo", async () => {
    await openRoute();
    const drag = transfer();
    fireEvent.dragStart(row("Cherry"), { dataTransfer: drag });
    place(row("Apple"));
    // Lit as a line, not as a page to go inside.
    expect(dragAt("dragOver", row("Apple"), drag, 2)).toBe(false);
    expect(line().hidden).toBe(false);
    expect(line().dataset.dropLine).toBe("before");
    expect(row("Apple").hasAttribute("data-drop-into")).toBe(false);
    await act(async () => void dragAt("drop", row("Apple"), drag, 2));
    await waitFor(() => expect(titles()).toEqual(["Cherry", "Apple", "Banana"]));
    expect(await routeText()).toContain("children_order: [C, A, B]");
    const notice = useWorkspace.getState().toasts.find((t) => t.text === "Moved “Cherry” before “Apple”");
    expect(notice?.action?.label).toBe("Undo");
    await act(async () => notice!.action!.run());
    await waitFor(() => expect(titles()).toEqual(["Apple", "Banana", "Cherry"]));
  });

  it("still nests a page dropped on the middle of a row", async () => {
    await openRoute();
    const drag = transfer();
    fireEvent.dragStart(row("Cherry"), { dataTransfer: drag });
    place(row("Apple"));
    expect(dragAt("dragOver", row("Apple"), drag, 14)).toBe(false);
    expect(row("Apple").hasAttribute("data-drop-into")).toBe(true);
    await act(async () => void dragAt("drop", row("Apple"), drag, 14));
    await waitFor(async () => expect((await vault.list()).find((n) => n.title === "Cherry")?.parent).toBe("A"));
  });

  it("says in one sentence that a page cannot go inside its own sub-page", async () => {
    await openRoute();
    const drag = transfer();
    fireEvent.dragStart(row("Route"), { dataTransfer: drag });
    place(row("Apple"));
    await act(async () => void dragAt("drop", row("Apple"), drag, 14));
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toContain("A page cannot go inside itself or its own sub-page.");
    expect((await vault.list()).find((n) => n.title === "Route")?.parent ?? null).toBeNull();
  });

  it("puts a page from elsewhere into the page and the place its line shows, as one thing with one Undo", async () => {
    vault = new MemoryVault({ ...VAULT, "library/date.md": "---\nid: D\ntitle: Date\n---\n" });
    await openRoute();
    const drag = transfer();
    fireEvent.dragStart(row("Date"), { dataTransfer: drag });
    place(row("Banana"));
    await act(async () => void dragAt("drop", row("Banana"), drag, 2));
    await waitFor(() => expect(titles()).toEqual(["Apple", "Date", "Banana", "Cherry"]));
    const { toasts } = useWorkspace.getState();
    expect(toasts.map((t) => t.text)).toEqual(["Put “Date” in “Route”"]);
    await act(async () => toasts[0]!.action!.run());
    await waitFor(async () => expect((await vault.list()).find((n) => n.title === "Date")?.parent ?? null).toBeNull());
  });

  it("moves the current row with Alt+Up and Alt+Down, and says so at the end", async () => {
    await openRoute();
    await standOn("Banana");
    await key("ArrowUp", { altKey: true });
    await waitFor(() => expect(titles()).toEqual(["Banana", "Apple", "Cherry"]));
    await key("ArrowDown", { altKey: true });
    await waitFor(() => expect(titles()).toEqual(["Apple", "Banana", "Cherry"]));
    await standOn("Cherry");
    await key("ArrowDown", { altKey: true });
    await waitFor(() => expect(useWorkspace.getState().toasts.map((t) => t.text)).toContain("“Cherry” is already last."));
  });

  it("offers Move up and Move down in the row menu", async () => {
    await openRoute();
    await press("Banana", "More for Banana");
    expect(screen.getByRole("menuitem", { name: /Move up/ })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: /Move down/ })).toBeTruthy();
  });
});
