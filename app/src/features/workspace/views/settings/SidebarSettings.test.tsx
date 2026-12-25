// Settings → Pages (where links open) and Settings → Sidebar (quick notes, views and sections).

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { usePrefs } from "../../prefs";
import { PageSettings } from "./PageSettings";
import { SidebarSettings } from "./SidebarSettings";

beforeEach(() => {
  localStorage.clear();
  usePrefs.setState({ pageLinksOpen: "here", rightReplaces: false, sidebarShowCards: false, navPinned: null, sidebarSections: null, sidebarOff: null });
});
afterEach(cleanup);

describe("where links open", () => {
  const select = () => screen.getByRole("combobox", { name: "Open links and sub-pages in" }) as HTMLSelectElement;

  it("offers the six places, the same tab to begin with, and keeps the choice", () => {
    render(<PageSettings />);
    expect([...select().options].map((o) => o.textContent)).toEqual(["The same tab", "A new tab", "To the right", "A side peek", "A center peek", "The side stack"]);
    expect(select().value).toBe("here");
    fireEvent.change(select(), { target: { value: "right" } });
    expect(usePrefs.getState().pageLinksOpen).toBe("right");
    expect(JSON.parse(localStorage.getItem("kasten.prefs")!).pageLinksOpen).toBe("right");
  });

  it("says whether opening to the right adds a tab or replaces the one there", () => {
    render(<PageSettings />);
    const group = screen.getByRole("radiogroup", { name: "Open to the right" });
    expect(within(group).getByRole("radio", { name: "Adds a tab" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(within(group).getByRole("radio", { name: "Replaces the tab" }));
    expect(usePrefs.getState().rightReplaces).toBe(true);
    fireEvent.click(within(group).getByRole("radio", { name: "Adds a tab" }));
    expect(usePrefs.getState().rightReplaces).toBe(false);
  });

  it("ignores a value it does not know when the select is changed to one", () => {
    render(<PageSettings />);
    fireEvent.change(select(), { target: { value: "sideways" } });
    expect(usePrefs.getState().pageLinksOpen).toBe("here");
  });
});

describe("the sidebar's settings", () => {
  it("keeps quick notes out of the sidebar until asked, and remembers the switch", () => {
    render(<SidebarSettings />);
    const quick = screen.getByRole("switch", { name: "Show quick notes under projects" }) as HTMLInputElement;
    expect(quick.checked).toBe(false);
    fireEvent.click(quick);
    expect(usePrefs.getState().sidebarShowCards).toBe(true);
    expect(JSON.parse(localStorage.getItem("kasten.prefs")!).sidebarShowCards).toBe(true);
  });

  it("shows the same lists as the sidebar, to turn on and off and to move", () => {
    render(<SidebarSettings />);
    const views = screen.getByRole("list", { name: "Views in the sidebar" });
    const inbox = within(views).getByRole("switch", { name: "Inbox" });
    // Views on show move; the first cannot go up.
    fireEvent.keyDown(inbox, { key: "ArrowUp", altKey: true });
    expect(usePrefs.getState().navPinned).toBeNull();
    fireEvent.keyDown(inbox, { key: "ArrowDown", altKey: true });
    expect(usePrefs.getState().navPinned).toEqual(["journal", "inbox", "tasks", "calendar", "slides"]);
    fireEvent.click(within(views).getByRole("switch", { name: "Trash" }));
    fireEvent.click(within(views).getByRole("switch", { name: "Tasks" }));
    expect(usePrefs.getState().navPinned).toEqual(["journal", "inbox", "calendar", "slides", "trash"]);
    fireEvent.click(within(screen.getByRole("list", { name: "Sections in the sidebar" })).getByRole("switch", { name: "Folders" }));
    expect(usePrefs.getState().sidebarOff).toEqual(["Recent", "Folders"]);
  });

  it("goes back to the usual arrangement", () => {
    usePrefs.setState({ navPinned: ["trash"], sidebarSections: ["Pages"], sidebarOff: ["Projects"] });
    render(<SidebarSettings />);
    const reset = () => screen.getByRole("button", { name: "Reset to the usual" }) as HTMLButtonElement;
    expect(reset().disabled).toBe(false);
    act(() => reset().click());
    const { navPinned, sidebarSections, sidebarOff } = usePrefs.getState();
    expect([navPinned, sidebarSections, sidebarOff]).toEqual([null, null, null]);
    expect(reset().disabled).toBe(true);
  });
});
