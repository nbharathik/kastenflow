// Pages inside pages from the sidebar, as in Notion: drop a page on another
// to put it inside, take it out again from its menu or by dropping it on its
// project, and undo a move from its notice.

import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { NOTE_DRAG } from "../../features/workspace/drag";
import { usePrefs } from "../../features/workspace/prefs";
import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { useWorkspace } from "../../features/workspace/store";
import { redoLast, undoLast } from "../../features/workspace/undo";
import { dragAt, freshWindow, order, renderShell, SEED, transfer } from "./test-shell";
import { choose, press, row, unfold } from "./test-tree";
import { forgetTree } from "./tree-state";

const VAULT = {
  ...SEED,
  "library/route.md": "---\nid: R\ntitle: Route\n---\nThe way there.\n",
  "library/stops.md": "---\ntitle: Stops\n---\n",
};

let vault: MemoryVault;

beforeEach(() => {
  freshWindow();
  vault = new MemoryVault(VAULT);
});
afterEach(cleanup);

const pathOf = async (title: string) => (await vault.list()).find((n) => n.title === title);

describe("pages inside pages in the sidebar", () => {
  it("puts a page dropped on another inside it, and takes it out from its menu", async () => {
    await renderShell(vault);
    const drag = transfer();
    fireEvent.dragStart(row("Stops"), { dataTransfer: drag });
    // A page does not take itself.
    expect(dragAt("dragOver", row("Stops"), drag, 0)).toBe(true);
    expect(dragAt("dragOver", row("Route"), drag, 0)).toBe(false);
    expect(row("Route").hasAttribute("data-drop-into")).toBe(true);
    await act(async () => void dragAt("drop", row("Route"), drag, 0));
    await waitFor(async () => expect((await pathOf("Stops"))?.parent).toBe("R"));
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toContain("Put “Stops” in “Route”");
    // Under Route now; out again from its menu.
    await waitFor(() => expect(row("Route").hasAttribute("aria-expanded")).toBe(true));
    await unfold("Route");
    await choose("Stops", "Take out of “Route”");
    await waitFor(async () => expect((await pathOf("Stops"))?.parent ?? null).toBeNull());
  });

  it("leaves the row of a page where it is as the page becomes a project, until the window opens again", async () => {
    await renderShell(new MemoryVault({ ...VAULT, "library/aims.md": "---\ntitle: Aims\n---\n" }));
    const before = ["alpha", "beta", "gamma", "library/aims.md", "library/route.md", "library/stops.md"];
    expect(order()).toEqual(before);
    const drag = transfer();
    fireEvent.dragStart(row("Stops"), { dataTransfer: drag });
    await act(async () => void dragAt("drop", row("Route"), drag, 0));
    await waitFor(() => expect(order()).toEqual(["alpha", "beta", "gamma", "library/aims.md", "route"]));
    // A place of its own is a step among the rows as they are shown.
    await choose("Route", /^Move up/);
    expect(order()).toEqual(["alpha", "beta", "gamma", "route", "library/aims.md"]);
    act(() => usePrefs.setState({ projectOrder: [] }));
    expect(order()).toEqual(["alpha", "beta", "gamma", "library/aims.md", "route"]);
    await act(async () => void (await undoLast()));
    await waitFor(() => expect(order()).toEqual(before));
    await act(async () => void (await redoLast()));
    await waitFor(() => expect(order()).toContain("route"));
    act(forgetTree);
    expect(order()).toEqual(["alpha", "beta", "gamma", "route", "library/aims.md"]);
  });

  it("takes a page out of its page when dropped on its own project, and moves undo", async () => {
    await renderShell(vault);
    // Route goes into Beta, with Undo.
    const drag = transfer();
    fireEvent.dragStart(row("Route"), { dataTransfer: drag });
    await act(async () => void dragAt("drop", row("Beta"), drag, 0));
    await waitFor(async () => expect((await pathOf("Route"))?.path).toBe("projects/beta/pages/route.md"));
    const notice = useWorkspace.getState().toasts.find((t) => t.text === "Moved “Route” to Beta");
    expect(notice?.action?.label).toBe("Undo");
    await act(async () => notice!.action!.run());
    await waitFor(async () => expect((await pathOf("Route"))?.path).toBe("library/route.md"));

    // Stops goes inside Beta's Plan; dropped on Beta, it comes out to the top of Beta.
    await unfold("Beta");
    const nest = transfer();
    fireEvent.dragStart(row("Stops"), { dataTransfer: nest });
    await act(async () => void dragAt("drop", row("Plan"), nest, 0));
    await waitFor(async () => expect((await pathOf("Stops"))?.path).toBe("projects/beta/pages/stops.md"));
    const plan = await pathOf("Plan");
    expect((await pathOf("Stops"))?.parent).toBe(plan?.id);
    await waitFor(() => expect(row("Plan").hasAttribute("aria-expanded")).toBe(true));
    await unfold("Plan");
    // Dropped on a row under Beta that does not take it (its own), it stays in Plan.
    const stray = transfer();
    fireEvent.dragStart(await waitFor(() => row("Stops")), { dataTransfer: stray });
    expect(dragAt("dragOver", row("Stops"), stray, 0)).toBe(true);
    await act(async () => void dragAt("drop", row("Stops"), stray, 0));
    await act(async () => new Promise((done) => setTimeout(done, 50)));
    expect((await pathOf("Stops"))?.parent).toBe(plan?.id);
    const out = transfer();
    fireEvent.dragStart(await waitFor(() => row("Stops")), { dataTransfer: out });
    expect(dragAt("dragOver", row("Beta"), out, 0)).toBe(false);
    await act(async () => void dragAt("drop", row("Beta"), out, 0));
    await waitFor(async () => expect((await pathOf("Stops"))?.parent ?? null).toBeNull());
    expect((await pathOf("Stops"))?.path).toBe("projects/beta/pages/stops.md");
  });

  it("moves several dropped on a project as one, with one Undo", async () => {
    await renderShell(vault);
    const drag = transfer();
    act(() => void fireEvent.dragStart(row("Route"), { dataTransfer: drag }));
    drag.setData(NOTE_DRAG, "library/route.md\nlibrary/stops.md");
    useWorkspace.setState({ toasts: [] });
    await act(async () => void dragAt("drop", row("Beta"), drag, 0));
    await waitFor(() => expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual(["Moved 2 pages to Beta"]));
    expect((await pathOf("Route"))?.path).toBe("projects/beta/pages/route.md");
    await act(async () => useWorkspace.getState().toasts[0]!.action!.run());
    expect((await pathOf("Route"))?.path).toBe("library/route.md");
    expect((await pathOf("Stops"))?.path).toBe("library/stops.md");
  });

  it("moves several dropped on a page as one, and one Undo makes that page a page again", async () => {
    vault = new MemoryVault({ ...VAULT, "library/aims.md": "---\nid: AIMS\ntitle: Aims\n---\nWhat for.\n" });
    const before = (await vault.list()).map((n) => n.path).sort();
    await renderShell(vault);
    const drag = transfer();
    act(() => void fireEvent.dragStart(row("Route"), { dataTransfer: drag }));
    drag.setData(NOTE_DRAG, "library/route.md\nlibrary/stops.md");
    useWorkspace.setState({ toasts: [] });
    await act(async () => void dragAt("drop", row("Aims"), drag, 0));
    await waitFor(() => expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual(["Moved 2 pages into “Aims”"]));
    expect([(await pathOf("Aims"))?.path, (await pathOf("Route"))?.path, (await pathOf("Stops"))?.path]).toEqual(["projects/aims/_project.md", "projects/aims/pages/route.md", "projects/aims/pages/stops.md"]);
    await act(async () => void (await undoLast()));
    await waitFor(async () => expect((await vault.list()).map((n) => n.path).sort()).toEqual(before));
  });

  it("offers a sub-page only on rows that hold pages", async () => {
    // Quick notes are left out of the sidebar unless asked for: a card is here to show it holds none.
    usePrefs.setState({ sidebarShowCards: true });
    await renderShell(new MemoryVault({ ...VAULT, "projects/beta/cards/idea.md": "---\ntitle: Idea\ntype: card\n---\n" }));
    await unfold("Beta");
    const offers = async (title: string) => {
      await press(title, `More for ${title}`);
      const found = screen.queryAllByRole("menuitem", { name: /^Add a (sub-)?page/ }).map((el) => el.textContent);
      await press(title, `More for ${title}`);
      return found;
    };
    expect(await offers("Beta")).toEqual(["Add a sub-page"]);
    expect(await offers("Plan")).toEqual(["Add a sub-page"]);
    expect(await offers("Idea")).toEqual([]);
  });
});
