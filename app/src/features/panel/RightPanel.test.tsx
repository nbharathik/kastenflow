import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../lib/store";
import { actionFor, loadCommands } from "../workspace/shortcuts";
import { useWorkspace } from "../workspace/store";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { PANEL_WIDTH, usePanel } from "./panel-store";
import { tabsFor } from "./tabs";
import { openWithPanel } from "./test-page";

const PATH = "library/plan.md";
const SEED = {
  [PATH]: "---\ntitle: Plan\ncreated: 2026-09-20T08:00:00Z\n---\n## Goals\n\nShip the panel this week.\n\n### Later\n\nPolish it.\n",
};

let vault: MemoryVault;

// The palette's commands load on their own in the app; here before a test resets the modules.
beforeAll(async () => {
  await loadCommands();
}, 120_000);

beforeEach(() => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
});
afterEach(cleanup);

const pane = () => useWorkspace.getState().layout.focus;

describe("Right panel", () => {
  it("shows the details in one tab, the history in the next and the comments in the third, and remembers which", async () => {
    const { panel } = await openWithPanel(vault, PATH, "history");
    const tabs = within(panel).getByRole("tablist", { name: "Panel" });
    expect(within(tabs).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Details", "History", "Comments"]);
    fireEvent.click(within(tabs).getByRole("tab", { name: "Details" }));
    expect(within(tabs).getByRole("tab", { name: "Details" }).getAttribute("aria-selected")).toBe("true");
    // Outline and facts, one under the other.
    for (const name of ["Outline", "About"]) expect(await within(panel).findByRole("region", { name })).toBeTruthy();
    fireEvent.keyDown(within(tabs).getByRole("tab", { name: "Details" }), { key: "ArrowRight" });
    expect(usePanel.getState().tab).toBe("history");
    expect(localStorage.getItem("kasten.panel.tab")).toBe("history");
  });

  it("has a project's tab only where a page is in one and the tab has its content", async () => {
    const note = (await vault.read(PATH)).meta;
    for (const project of [null, "trip"]) expect(tabsFor({ ...note, project }).map((t) => t.id).filter((id) => id !== "project")).toEqual(["details", "history", "comments"]);
    expect(tabsFor({ ...note, project: null }).map((t) => t.id)).not.toContain("project");
  });

  it("shows the outline from the live page and the page's facts, the first folded length in the heading", async () => {
    const { panel } = await openWithPanel(vault, PATH, "details");
    const outline = await within(panel).findByRole("region", { name: "Outline" });
    const rows = () => within(within(outline).getByRole("list")).queryAllByRole("button");
    await expect.poll(() => rows().map((b) => b.textContent)).toEqual(["Goals", "Later"]);
    // One stop for Tab; the arrows go through the headings.
    expect(rows().map((b) => b.tabIndex)).toEqual([0, -1]);
    rows()[0]!.focus();
    fireEvent.keyDown(rows()[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(rows()[1]);

    const facts = within(panel).getByRole("region", { name: "About" });
    const heading = within(facts).getByRole("button", { name: /^About/ });
    await expect.poll(() => heading.textContent).toBe("About9 words, 1 min");
    fireEvent.click(heading);
    expect(heading.getAttribute("aria-expanded")).toBe("true");
    expect(facts.textContent).toMatch(/Words\d+/);
    expect(facts.textContent).toContain(PATH);
    expect(facts.textContent).toContain("2026");
  });

  it("remembers a folded group for the next page", async () => {
    const { panel } = await openWithPanel(vault, PATH, "details");
    fireEvent.click(within(await within(panel).findByRole("region", { name: "Outline" })).getByRole("button", { name: "Outline" }));
    cleanup();
    const next = await openWithPanel(new MemoryVault({ "library/next.md": "---\ntitle: Next\n---\n## One\n" }), "library/next.md", "details");
    const outline = await within(next.panel).findByRole("region", { name: "Outline" });
    expect(within(outline).getByRole("button", { name: "Outline" }).getAttribute("aria-expanded")).toBe("false");
    expect(within(outline).queryByRole("list")).toBeNull();
  });

  it("shows nothing about what an empty new page does not have", async () => {
    const { panel } = await openWithPanel(new MemoryVault({ "library/new.md": "---\ntitle: New\n---\n" }), "library/new.md", "details");
    await within(panel).findByRole("region", { name: "About" });
    // Whatever is read late has come by now.
    await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
    expect(within(panel).getAllByRole("region").map((r) => r.getAttribute("aria-label"))).toEqual(["About"]);
    expect(panel.textContent).not.toMatch(/\b(no|none|nothing|yet|empty)\b/i);
    expect(within(panel).getByRole("button", { name: "Add to this page" })).toBeTruthy();
  });

  it("goes to the comments with the keyboard in the field, from Add", async () => {
    const { panel } = await openWithPanel(vault, PATH, "details");
    fireEvent.click(await within(panel).findByRole("button", { name: "Add to this page" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Comment" }));
    expect(within(panel).getByRole("tab", { name: "Comments" }).getAttribute("aria-selected")).toBe("true");
    const field = await within(panel).findByRole("textbox", { name: "Comment on this page" });
    await expect.poll(() => document.activeElement).toBe(field);
  });

  it("opens on History with Ctrl+Shift+Y (Ctrl+Shift+H is the editor's highlight), closes with its button", async () => {
    await openWithPanel(vault, PATH, "details");
    act(() => useShell.setState({ panels: [] }));
    expect(screen.queryByRole("complementary", { name: "Page details" })).toBeNull();
    expect(actionFor(new KeyboardEvent("keydown", { key: "H", ctrlKey: true, shiftKey: true }))).toBeNull();
    const action = actionFor(new KeyboardEvent("keydown", { key: "Y", ctrlKey: true, shiftKey: true }));
    act(() => action!());
    expect(useShell.getState().panels).toEqual([useWorkspace.getState().layout.focus]);
    const tab = screen.getByRole("tab", { name: "History" });
    expect(tab.getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Close panel" }));
    expect(screen.queryByRole("complementary", { name: "Page details" })).toBeNull();
  });

  it("resizes within bounds and keeps the width", async () => {
    const { panel } = await openWithPanel(vault, PATH, "details");
    act(() => usePanel.getState().setWidth(pane(), PANEL_WIDTH.initial));
    const handle = within(panel).getByRole("separator", { name: "Resize the panel" });
    fireEvent.keyDown(handle, { key: "ArrowLeft" });
    expect(panel.style.width).toBe(`${PANEL_WIDTH.initial + 16}px`);
    expect(localStorage.getItem("kasten.panel.width")).toBe(String(PANEL_WIDTH.initial + 16));
    fireEvent.keyDown(handle, { key: "End" });
    expect(panel.style.width).toBe(`${PANEL_WIDTH.max}px`);
    act(() => usePanel.getState().setWidth(pane(), 10, true));
    expect(panel.style.width).toBe(`${PANEL_WIDTH.min}px`);
    fireEvent.doubleClick(handle);
    expect(panel.style.width).toBe(`${PANEL_WIDTH.initial}px`);

    // Dragging the edge left widens the panel; the width is kept on release.
    fireEvent.pointerDown(handle, { button: 0, clientX: 1000 });
    fireEvent.pointerMove(window, { clientX: 900 });
    expect(panel.style.width).toBe(`${PANEL_WIDTH.initial + 100}px`);
    expect(localStorage.getItem("kasten.panel.width")).toBe(String(PANEL_WIDTH.initial));
    fireEvent.pointerUp(window, { clientX: 900 });
    expect(localStorage.getItem("kasten.panel.width")).toBe(String(PANEL_WIDTH.initial + 100));
    fireEvent.pointerMove(window, { clientX: 500 });
    expect(panel.style.width).toBe(`${PANEL_WIDTH.initial + 100}px`);
  });

  // Last: what is loaded after the reset has its own copy of every store.
  it("opens an old saved tab as the details", async () => {
    localStorage.setItem("kasten.panel.tab", "outline");
    vi.resetModules();
    const { usePanel: fresh } = await import("./panel-store");
    expect(fresh.getState().tab).toBe("details");
  });
});
