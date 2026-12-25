// Settings → Pages: the text size is one of four, kept for every page that
// does not set its own; and how pages open, with one way back for the group.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { usePrefs } from "../../prefs";
import { useWorkspace } from "../../store";
import { PageSettings } from "./PageSettings";

beforeEach(() => {
  localStorage.clear();
  usePrefs.getState().set({ textSize: "normal" });
});
afterEach(cleanup);

describe("Text size", () => {
  const group = () => screen.getByRole("radiogroup", { name: "Text size" });
  const chosen = () => within(group()).getAllByRole("radio").filter((r) => r.getAttribute("aria-checked") === "true").map((r) => r.textContent);

  it("offers four sizes, with Normal chosen to begin with", () => {
    render(<PageSettings />);
    expect(within(group()).getAllByRole("radio").map((r) => r.textContent)).toEqual(["Small", "Normal", "Large", "Extra large"]);
    expect(chosen()).toEqual(["Normal"]);
  });

  it("is kept, for each of the sizes", async () => {
    render(<PageSettings />);
    for (const [label, size] of [["Large", "large"], ["Extra large", "xl"], ["Small", "small"], ["Normal", "normal"]] as const) {
      await act(async () => fireEvent.click(within(group()).getByRole("radio", { name: label })));
      expect(usePrefs.getState().textSize).toBe(size);
      expect(JSON.parse(localStorage.getItem("kasten.prefs")!).textSize).toBe(size);
      expect(chosen()).toEqual([label]);
    }
  });

  it("shows the size that was kept", () => {
    usePrefs.getState().set({ textSize: "xl" });
    render(<PageSettings />);
    expect(chosen()).toEqual(["Extra large"]);
  });

  it("marks nothing as changed in a new installation: what a row resets to is what the app begins with", () => {
    usePrefs.setState(usePrefs.getInitialState());
    render(<PageSettings />);
    expect(screen.queryAllByRole("img", { name: "Changed from the usual" })).toHaveLength(0);
    act(() => usePrefs.getState().set({ peekMode: "center", rightReplaces: true }));
    fireEvent.click(screen.getByRole("button", { name: "Reset Pages in views" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset Open to the right" }));
    expect(usePrefs.getState()).toMatchObject({ peekMode: "full", rightReplaces: false });
  });

  it("no longer has the Small text switch", () => {
    render(<PageSettings />);
    expect(screen.queryByRole("switch", { name: "Small text" })).toBeNull();
  });
});

describe("How pages open", () => {
  const USUAL = { pageLinksOpen: "here", peekMode: "full", sidebarOpens: null, projectOverview: "panel", openButton: true, rightReplaces: false, newTabs: false } as const;
  const CHANGED = { pageLinksOpen: "peek-side", peekMode: "center", sidebarOpens: "tab", projectOverview: "side", openButton: false, rightReplaces: true, newTabs: true } as const;
  const reset = () => screen.queryByRole("button", { name: "Reset" });
  const list = (name: string) => screen.getByRole("combobox", { name }) as HTMLSelectElement;
  const options = (name: string) => [...list(name).options].map((o) => o.textContent);

  beforeEach(() => {
    act(() => usePrefs.getState().set(USUAL));
    useWorkspace.setState({ toasts: [] });
  });

  it("offers a way back only while something differs, whichever it is", () => {
    render(<PageSettings />);
    for (const key of Object.keys(USUAL) as (keyof typeof USUAL)[]) {
      expect(reset(), key).toBeNull();
      act(() => usePrefs.getState().set({ [key]: CHANGED[key] }));
      expect(reset(), key).not.toBeNull();
      act(() => usePrefs.getState().set({ [key]: USUAL[key] }));
    }
  });

  it("puts all of it back at once, and Undo brings it back", async () => {
    usePrefs.getState().set({ ...CHANGED, textSize: "large" });
    render(<PageSettings />);
    fireEvent.click(reset()!);
    expect(usePrefs.getState()).toMatchObject({ ...USUAL, textSize: "large" });
    expect(JSON.parse(localStorage.getItem("kasten.prefs")!)).toMatchObject(USUAL);
    const { toasts } = useWorkspace.getState();
    expect(toasts).toHaveLength(1);
    expect(toasts[0]!.action!.label).toBe("Undo");
    await act(async () => void (await toasts[0]!.action!.run()));
    expect(usePrefs.getState()).toMatchObject(CHANGED);
    expect(reset()).not.toBeNull();
  });

  it("does not undo over a choice made since", async () => {
    usePrefs.getState().set(CHANGED);
    render(<PageSettings />);
    fireEvent.click(reset()!);
    const undo = useWorkspace.getState().toasts[0]!.action!;
    act(() => usePrefs.getState().set({ peekMode: "side" }));
    await act(async () => void (await undo.run()));
    expect(usePrefs.getState()).toMatchObject({ ...USUAL, peekMode: "side" });
  });

  it("lets the sidebar do as links do, or have a way of its own", () => {
    render(<PageSettings />);
    expect(options("Pages in the sidebar")).toEqual(["As links do", "Full page", "Side peek", "Center peek", "To the right", "New tab"]);
    fireEvent.change(list("Pages in the sidebar"), { target: { value: "here" } });
    expect(usePrefs.getState().sidebarOpens).toBe("here");
    fireEvent.click(screen.getByRole("button", { name: "Reset Pages in the sidebar" }));
    expect(usePrefs.getState().sidebarOpens).toBeNull();
    expect(list("Pages in the sidebar").selectedOptions[0]!.textContent).toBe("As links do");
  });

  it("offers the side stack only to who has it chosen", () => {
    usePrefs.getState().set({ pageLinksOpen: "stack" });
    render(<PageSettings />);
    expect(options("Links and sub-pages").at(-1)).toBe("Side stack");
    expect(options("Pages in the sidebar")).not.toContain("Side stack");
  });
});
