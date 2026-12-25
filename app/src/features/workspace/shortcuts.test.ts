import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../lib/store";
import { actionFor, loadCommands, runFor, useGlobalShortcuts } from "./shortcuts";
import { useWorkspace } from "./store";
import { useSettingsJump } from "./views/settings/jump";
import { useDrafts } from "./views/settings/leaving";

const press = (key: string, mods: KeyboardEventInit = {}) => new KeyboardEvent("keydown", { key, ...mods });

afterEach(() => {
  document.body.innerHTML = "";
  useShell.setState({ paletteOpen: false, shortcutsOpen: false });
  useWorkspace.setState({ ready: true });
});

describe("Window keys", () => {
  it("leave the page behind an open dialog alone", () => {
    document.body.innerHTML = '<div role="dialog" aria-modal="true" aria-label="Templates"></div>';
    expect(actionFor(press("n", { ctrlKey: true }))).toBeNull();
    expect(actionFor(press("w", { ctrlKey: true }))).toBeNull();
    expect(actionFor(press("k", { ctrlKey: true }))).toBeNull();
  });

  it("still close the palette and the shortcut sheet with the key that opened them", () => {
    document.body.innerHTML = '<div role="dialog" aria-modal="true" aria-label="Search and commands"></div>';
    useShell.setState({ paletteOpen: true });
    expect(actionFor(press("k", { ctrlKey: true }))).toBe(runFor("palette"));
    useShell.setState({ paletteOpen: false, shortcutsOpen: true });
    expect(actionFor(press("?", { ctrlKey: true, shiftKey: true }))).toBe(runFor("shortcuts"));
    expect(actionFor(press("k", { ctrlKey: true }))).toBeNull();
  });

  it("open the palette in place of Settings, once a half-filled form there may go", () => {
    document.body.innerHTML = '<div role="dialog" aria-modal="true" aria-label="Settings"><input></div>';
    useSettingsJump.setState({ open: true });
    const box = document.querySelector("input")!;
    const left = vi.fn();
    box.addEventListener("blur", left);
    box.focus();
    useDrafts.setState({ count: 1 });
    actionFor(press("k", { ctrlKey: true }))!();
    expect([useSettingsJump.getState().open, useShell.getState().paletteOpen]).toEqual([true, false]);
    useDrafts.getState().asked!();
    // What is typed in a box is saved as it is left.
    expect(left).toHaveBeenCalled();
    expect([useSettingsJump.getState().open, useShell.getState().paletteOpen]).toEqual([false, true]);
    useDrafts.setState({ count: 0, asked: null });
    // A dialog over Settings keeps the key.
    useShell.setState({ paletteOpen: false });
    useSettingsJump.setState({ open: true });
    document.body.insertAdjacentHTML("beforeend", '<div role="dialog" aria-modal="true"></div>');
    expect(actionFor(press("k", { ctrlKey: true }))).toBeNull();
    useSettingsJump.setState({ open: false });
  });

  it("work as usual with no dialog open", () => {
    expect(actionFor(press("n", { ctrlKey: true }))).toBe(runFor("new-card"));
  });

  it("run a key pressed before the commands are loaded as soon as they are", async () => {
    const open = useShell.getState().sidebarOpen;
    const hook = renderHook(() => useGlobalShortcuts());
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "\\", ctrlKey: true, cancelable: true }));
    // The first load transforms the commands' modules, which takes a while in a test.
    await vi.waitFor(() => expect(useShell.getState().sidebarOpen).toBe(!open), { timeout: 60_000, interval: 100 });
    hook.unmount();
    // And a key pressed once they are loaded runs at once.
    await loadCommands();
    const again = renderHook(() => useGlobalShortcuts());
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "\\", ctrlKey: true, cancelable: true }));
    expect(useShell.getState().sidebarOpen).toBe(open);
    again.unmount();
  }, 90_000);

  it("say what is missing, and change nothing unseen, where they have nothing to work on", async () => {
    await loadCommands();
    const { layout, place } = useWorkspace.getState();
    useWorkspace.setState({ place: { view: "home" }, layout: { ...layout, closed: [] }, toasts: [] });
    const panels = useShell.getState().panels;
    const said = () => useWorkspace.getState().toasts.map((t) => t.text);
    for (const id of ["panel", "toggle-properties", "reopen-tab"]) runFor(id)!();
    expect(said()).toEqual(["The right panel belongs to a page. Open one first", "Open a page first", "No closed tab to open again"]);
    expect(useShell.getState().panels).toBe(panels);
    runFor("peek-next")!();
    await vi.waitFor(() => expect(said()).toContain("Open a page beside a list first"));
    useWorkspace.setState({ place, layout, toasts: [] });
  }, 60_000);

  it("hold a key pressed while the vault opens, and run it once it is open", async () => {
    await loadCommands();
    useWorkspace.setState({ ready: false });
    const hook = renderHook(() => useGlobalShortcuts());
    const open = useShell.getState().sidebarOpen;
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "\\", ctrlKey: true, cancelable: true }));
    expect(useShell.getState().sidebarOpen).toBe(open);
    useWorkspace.setState({ ready: true });
    expect(useShell.getState().sidebarOpen).toBe(!open);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "\\", ctrlKey: true, cancelable: true }));
    expect(useShell.getState().sidebarOpen).toBe(open);
    hook.unmount();
  });
});
