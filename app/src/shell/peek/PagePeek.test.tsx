import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { mockReactFlow } from "../../features/boards/canvas/test/flow-mocks";
import { usePeek } from "../../features/peek/store";
import { usePrefs } from "../../features/workspace/prefs";
import { MemoryVault } from "../../features/workspace/preview/memory-vault";
import { loadNotePage } from "../../features/workspace/page/LazyNotePage";
import { derive } from "../../features/workspace/store-layout";
import { useWorkspace } from "../../features/workspace/store";
import { initialLayout } from "../../features/workspace/tabs";
import { AppShell } from "../AppShell";

const SEED = {
  "library/plan.md": "---\ntitle: Plan\n---\nThe plan, with [[Other]] in it.\n",
  "library/notes.md": "---\ntitle: Notes\n---\nSome notes.\n",
  "library/other.md": "---\ntitle: Other\n---\nAnother page.\n",
  "library/map.canvas": '{"nodes":[{"id":"s","type":"text","text":"A sticky","x":0,"y":0,"width":260,"height":120}],"edges":[],"x-kasten":{"title":"Map"}}',
};

beforeAll(async () => { await loadNotePage(); }, 60_000);

async function shell() {
  render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
  await screen.findByRole("navigation", { name: "Sidebar" });
  await act(async () => useWorkspace.getState().openPath("library/notes.md"));
}

beforeEach(() => {
  localStorage.clear();
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], stack: [], stackOpen: false });
  usePeek.setState({ peek: null });
  usePrefs.getState().set({ peekMode: "center" });
});
afterEach(cleanup);

describe("page peeks", () => {
  it("peeks at a page in the center, and closes with Escape", async () => {
    await shell();
    await act(async () => useWorkspace.getState().openPath("library/plan.md", "peek"));
    // The first peek in a run fetches its code.
    const peek = await screen.findByRole("dialog", { name: "Page peek" }, { timeout: 10_000 });
    expect(peek.querySelector(".kasten-peek-title")?.textContent).toContain("Plan");
    // The view behind stays where it was.
    expect(useWorkspace.getState().place.path).toBe("library/notes.md");
    // Drawn is not yet listening: it takes the keys once it has the focus.
    await vi.waitFor(() => expect(peek.contains(document.activeElement)).toBe(true));
    await act(async () => fireEvent.keyDown(document, { key: "Escape" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "Page peek" })).toBeNull());
  });

  it("shows a whiteboard with its name, Present and its menu in the peek's own row", async () => {
    mockReactFlow();
    await shell();
    await act(async () => useWorkspace.getState().openPath("library/map.canvas", "peek"));
    const peek = await screen.findByRole("dialog", { name: "Page peek" });
    const present = await within(peek).findByRole("button", { name: "Present" }, { timeout: 10_000 });
    expect(present.closest("header")!.textContent).toContain("Map");
    expect(within(peek).getAllByRole("button", { name: "Board actions" })).toHaveLength(1);
    expect(within(peek).queryByRole("toolbar", { name: "Whiteboard actions" })).toBeNull();
    fireEvent.click(within(peek).getByRole("button", { name: "Board actions" }));
    // The row above has the ways to show it, and focus mode is the page's behind it.
    const rows = within(screen.getByRole("menu", { name: "Board actions" })).getAllByRole("menuitem").map((row) => row.textContent);
    for (const label of ["Layout", "Rename…", "Move to Trash"]) expect(rows).toContain(label);
    fireEvent.click(screen.getByRole("menuitem", { name: "Open in" }));
    expect(within(screen.getByRole("menu", { name: "Open in" })).getAllByRole("menuitem").map((row) => row.querySelector("[data-menu-label]")!.textContent)).toEqual(["To the right", "New tab"]);
  });

  it("follows a link inside the peek in the peek, keeping the page behind", async () => {
    await shell();
    await act(async () => useWorkspace.getState().openPath("library/plan.md", "peek"));
    const peek = await screen.findByRole("dialog", { name: "Page peek" });
    const link = await vi.waitFor(() => peek.querySelector<HTMLElement>(".kasten-mention") ?? Promise.reject(new Error("no link yet")), { timeout: 10_000 });
    await act(async () => link.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })));
    expect(usePeek.getState().peek).toEqual({ path: "library/other.md", mode: "center" });
    expect(useWorkspace.getState().place.path).toBe("library/notes.md");
  });

  it("moves to the side, stays wherever one presses, closes by its button, and opens as a full page", async () => {
    await shell();
    await act(async () => useWorkspace.getState().openPath("library/plan.md", "peek"));
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Open in side peek" })));
    expect(usePeek.getState().peek).toEqual({ path: "library/plan.md", mode: "side" });
    const peek = screen.getByRole("dialog", { name: "Page peek" });
    const pane = screen.getAllByRole("region", { name: "Pane" })[0]!;
    // On its own empty space, behind it and in the sidebar.
    for (const place of [peek, peek.querySelector(".kasten-peek-body")!, peek.querySelector(".kasten-peek-head")!, pane, screen.getByRole("navigation", { name: "Sidebar" })]) {
      await act(async () => {
        fireEvent.pointerDown(place);
        fireEvent.click(place);
      });
      expect(usePeek.getState().peek?.path).toBe("library/plan.md");
    }
    await act(async () => fireEvent.click(within(peek).getByRole("button", { name: "Close" })));
    expect(usePeek.getState().peek).toBeNull();

    await act(async () => useWorkspace.getState().openPath("library/plan.md", "peek"));
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Open as full page" })));
    // The peek goes as the full page is drawn.
    await waitFor(() => expect(usePeek.getState().peek).toBeNull());
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "library/plan.md" });
  });

  it("stays while rows and buttons beside it are pressed, and closes when the view beside goes elsewhere", async () => {
    await shell();
    await act(async () => useWorkspace.getState().openPath("library/plan.md", "peek-side"));
    const peek = await screen.findByRole("dialog", { name: "Page peek" });
    const pane = screen.getAllByRole("region", { name: "Pane" })[0]!;
    // Beside the panes, not over them.
    expect(peek.parentElement?.contains(pane)).toBe(true);
    await act(async () => fireEvent.pointerDown(within(pane).getAllByRole("button")[0]!));
    await act(async () => fireEvent.pointerDown(within(screen.getByRole("navigation", { name: "Sidebar" })).getAllByRole("button")[0]!));
    expect(usePeek.getState().peek?.path).toBe("library/plan.md");
    await act(async () => useWorkspace.getState().openPath("library/other.md", "full"));
    expect(usePeek.getState().peek).toBeNull();
  });

  it("slides out once it is closed, out of reach, and the view has its room and the keys at once", async () => {
    document.documentElement.dataset.motion = "on";
    try {
      await shell();
      await act(async () => useWorkspace.getState().openPath("library/plan.md", "peek-side"));
      const peek = await screen.findByRole("dialog", { name: "Page peek" });
      expect(peek.dataset.state).toBe("open");
      within(peek).getByRole("button", { name: "Close" }).focus();
      await act(async () => fireEvent.keyDown(document.body, { key: "Escape" }));
      expect(usePeek.getState().peek).toBeNull();
      expect(peek.isConnected).toBe(true);
      expect([peek.dataset.state, peek.hasAttribute("inert")]).toEqual(["closing", true]);
      expect(peek.contains(document.activeElement)).toBe(false);
      // Opened again meanwhile, it is the same one, back in its place.
      await act(async () => useWorkspace.getState().openPath("library/other.md", "peek-side"));
      expect([peek.isConnected, peek.dataset.state, peek.hasAttribute("inert")]).toEqual([true, "open", false]);
      await act(async () => usePeek.getState().close());
      await waitFor(() => expect(peek.isConnected).toBe(false));
    } finally {
      delete document.documentElement.dataset.motion;
    }
  });

  it("is made wider from its edge with the keys, and keeps that", async () => {
    await shell();
    await act(async () => useWorkspace.getState().openPath("library/plan.md", "peek-side"));
    const edge = await screen.findByRole("separator", { name: "Resize the peek" });
    const was = Number(edge.getAttribute("aria-valuenow"));
    await act(async () => fireEvent.keyDown(edge, { key: "ArrowLeft" }));
    expect(Number(edge.getAttribute("aria-valuenow"))).toBe(was + 16);
    expect(localStorage.getItem("kasten.peek.width")).toBe(String(was + 16));
  });

  it("gets its old width back with Escape while its edge is dragged, and stays open", async () => {
    await shell();
    await act(async () => useWorkspace.getState().openPath("library/plan.md", "peek-side"));
    const edge = await screen.findByRole("separator", { name: "Resize the peek" });
    const was = edge.getAttribute("aria-valuenow");
    await act(async () => fireEvent.pointerDown(edge, { button: 0, clientX: 600, pointerId: 1 }));
    await act(async () => fireEvent.pointerMove(window, { clientX: 540, pointerId: 1 }));
    expect(edge.getAttribute("aria-valuenow")).not.toBe(was);
    await act(async () => fireEvent.keyDown(document.body, { key: "Escape" }));
    expect(edge.getAttribute("aria-valuenow")).toBe(was);
    expect(document.body.classList.contains("kasten-resizing")).toBe(false);
    expect(usePeek.getState().peek).not.toBeNull();
  });

  it("opens the page in place when Settings asks for full pages", async () => {
    usePrefs.getState().set({ peekMode: "full" });
    await shell();
    await act(async () => useWorkspace.getState().openPath("library/plan.md", "peek"));
    expect(usePeek.getState().peek).toBeNull();
    expect(useWorkspace.getState().place.path).toBe("library/plan.md");
  });

  it("goes back with the mouse's back button, closing a peek first", async () => {
    await shell();
    await act(async () => useWorkspace.getState().openPath("library/plan.md"));
    await act(async () => useWorkspace.getState().openPath("library/notes.md", "peek"));
    await act(async () => fireEvent.mouseUp(window, { button: 3 }));
    expect(usePeek.getState().peek).toBeNull();
    expect(useWorkspace.getState().place.path).toBe("library/plan.md");
    await act(async () => fireEvent.mouseUp(window, { button: 3 }));
    expect(useWorkspace.getState().place.path).toBe("library/notes.md");
    await act(async () => fireEvent.mouseUp(window, { button: 4 }));
    expect(useWorkspace.getState().place.path).toBe("library/plan.md");
  });

  it("opens a deck as a full tab, never in a peek", async () => {
    await shell();
    await act(async () => useWorkspace.getState().openPath("talks/pitch.deck", "peek"));
    expect(usePeek.getState().peek).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Page peek" })).toBeNull();
    expect(useWorkspace.getState().place).toEqual({ view: "slides", path: "talks/pitch.deck" });
    await act(async () => useWorkspace.getState().openPath("talks/other.deck", "peek-side"));
    expect(usePeek.getState().peek).toBeNull();
    expect(useWorkspace.getState().place).toEqual({ view: "slides", path: "talks/other.deck" });
  });

  it("sends a peek that was asked for a deck some other way to a tab, without drawing the page editor", async () => {
    await shell();
    await act(async () => usePeek.getState().open("talks/late.deck", "side"));
    expect(usePeek.getState().peek).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Page peek" })).toBeNull();
    expect(useWorkspace.getState().place).toEqual({ view: "slides", path: "talks/late.deck" });
  });

  it("opens a page in the side peek from the page menu", async () => {
    await shell();
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Page options" })));
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "Open in" })));
    await act(async () => fireEvent.click(within(screen.getByRole("menu", { name: "Open in" })).getByRole("menuitem", { name: "Side peek" })));
    expect(usePeek.getState().peek).toEqual({ path: "library/notes.md", mode: "side" });
  });
});
