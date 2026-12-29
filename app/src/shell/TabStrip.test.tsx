import { act, cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { derive } from "../features/workspace/store-layout";
import { useWorkspace } from "../features/workspace/store";
import { initialLayout } from "../features/workspace/tabs";
import { canMoveBy, moveTabBy, sendTabAcross, withFront } from "./tab-actions";
import { placesFor, slotNear } from "./tab-drag";
import { TabStrip } from "./TabStrip";

const pane = () => useWorkspace.getState().layout.panes[0]!;
const strip = () => <TabStrip pane={pane()} />;

beforeEach(() => {
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], stack: [], stackOpen: false });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the tab strip", () => {
  it("keeps the new-tab button out of the tabs that scroll", () => {
    render(strip());
    const tabs = screen.getByRole("tablist", { name: "Tabs" });
    expect(within(tabs).queryByRole("button", { name: "New tab" })).toBeNull();
    expect(screen.getByRole("button", { name: "New tab" })).toBeTruthy();
  });

  it("opens a tab's menu where it was asked for, and its items act on that tab", () => {
    const view = render(strip());
    act(() => useWorkspace.getState().openTab({ view: "inbox" }));
    view.rerender(strip());
    const tab = screen.getByRole("tab", { name: /Inbox/ });
    act(() => {
      tab.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: window.innerWidth - 2, clientY: window.innerHeight - 2 }));
    });
    const menu = screen.getByRole("menu", { name: "Tab options" });
    expect(within(menu).getAllByRole("menuitem").map((i) => i.textContent)).toEqual(expect.arrayContaining(["Pin tab", expect.stringMatching(/^Open in split view/), "Move tab left", "Close other tabs", expect.stringMatching(/^Close tab/)]));
    act(() => within(menu).getByRole("menuitem", { name: "Pin tab" }).click());
    expect(pane().tabs.find((t) => t.place.view === "inbox")?.pinned).toBe(true);
    expect(screen.queryByRole("menu", { name: "Tab options" })).toBeNull();
  });

  it("brings the tab shown into view, and fades an edge with more beyond it", () => {
    const shown = vi.spyOn(HTMLElement.prototype, "scrollIntoView").mockImplementation(() => {});
    const view = render(strip());
    for (const view of ["inbox", "tasks", "calendar"] as const) act(() => useWorkspace.getState().openTab({ view }));
    const list = screen.getByRole("tablist", { name: "Tabs" });
    // Wider than it shows, scrolled to its start.
    Object.defineProperties(list, { scrollWidth: { value: 900, configurable: true }, clientWidth: { value: 300, configurable: true } });
    view.rerender(strip());
    expect(shown).toHaveBeenCalled();
    expect(shown.mock.contexts.at(-1)).toBe(screen.getByRole("tab", { name: /Calendar/ }));
    act(() => list.dispatchEvent(new Event("scroll")));
    expect(list.className).toContain("is-clipped-end");
    expect(list.className).not.toContain("is-clipped-start");
    Object.defineProperty(list, "scrollLeft", { value: 600, configurable: true });
    act(() => list.dispatchEvent(new Event("scroll")));
    expect(list.className).toContain("is-clipped-start");
    expect(list.className).not.toContain("is-clipped-end");
  });

  it("takes the focus along when the next tab is asked for by its key", () => {
    const view = render(strip());
    act(() => useWorkspace.getState().openTab({ view: "inbox" }));
    view.rerender(strip());
    screen.getByRole("tab", { name: /Inbox/ }).focus();
    act(() => useWorkspace.getState().cycleTab(1));
    view.rerender(strip());
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: /Home/ }));
  });

  it("moves and closes tabs without the pointer, and closes a pane with its last tab", () => {
    const view = render(strip());
    act(() => useWorkspace.getState().openTab({ view: "inbox" }));
    act(() => useWorkspace.getState().openTab({ view: "tasks" }));
    act(() => withFront((p, tab) => moveTabBy(p, tab, -1)));
    expect(pane().tabs.map((t) => t.place.view)).toEqual(["home", "tasks", "inbox"]);
    expect(canMoveBy(-1)).toBe(true);
    act(() => withFront(sendTabAcross));
    expect(useWorkspace.getState().layout.panes.map((p) => p.tabs.map((t) => t.place.view))).toEqual([["home", "inbox"], ["tasks"]]);
    act(() => useWorkspace.getState().closeTab());
    expect(useWorkspace.getState().layout.panes).toHaveLength(1);
    view.rerender(strip());
    const inbox = screen.getByRole("tab", { name: "Inbox" });
    act(() => void inbox.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", bubbles: true })));
    expect(pane().tabs.map((t) => t.place.view)).toEqual(["home"]);
  });
});

describe("where a dragged tab lands", () => {
  const slots = [
    { left: 10, width: 30, pinned: true },
    { left: 42, width: 100, pinned: false },
    { left: 144, width: 60, pinned: false },
  ];
  it("makes room at the nearest place, and keeps pinned tabs in front", () => {
    expect(placesFor(slots, 80, null)).toEqual([10, 42, 144]);
    expect(placesFor(slots, 80, 1)).toEqual([10, 124, 226]);
    expect([0, 60, 130, 400].map((x) => slotNear(slots, x, false))).toEqual([1, 1, 2, 3]);
    expect(slotNear(slots, 400, true)).toBe(1);
    expect(slotNear([], 400, false)).toBe(0);
  });
});
