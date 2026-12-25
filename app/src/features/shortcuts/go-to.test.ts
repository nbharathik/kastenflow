// G, then a letter: to a view, never while typing, and with no letter taken from a list.

import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { commandOf } from "../../ui/list-core";
import { COMMANDS } from "../workspace/overlays/commands";
import { usePrefs } from "../workspace/prefs";
import { loadCommands, useGlobalShortcuts } from "../workspace/shortcuts";
import { useWorkspace } from "../workspace/store";
import { GO_KEYS, GO_NAMES } from "./go-keys";
import { GO_WAIT_MS } from "./go-to";

const press = (key: string, target: EventTarget = document.body, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};
const view = () => useWorkspace.getState().place.view;
let hook: { unmount(): void };

beforeEach(async () => {
  await loadCommands();
  useWorkspace.setState({ ready: true });
  useWorkspace.getState().go({ view: "home" });
  hook = renderHook(() => useGlobalShortcuts());
}, 90_000);
afterEach(() => {
  press("Escape");
  hook.unmount();
  vi.useRealTimers();
  document.body.innerHTML = "";
  usePrefs.getState().set({ singleKeys: true });
});

describe("G, then a letter", () => {
  it("has one letter and one command for each place", () => {
    expect(new Set(GO_KEYS.map(([letter]) => letter)).size).toBe(GO_KEYS.length);
    for (const [, id] of GO_KEYS) {
      expect(COMMANDS.some((c) => c.id === id), id).toBe(true);
      expect(GO_NAMES[id]).toBeTruthy();
    }
  });

  it("takes no letter a list has: G is free there, and the second letter is not heard by it", () => {
    expect(commandOf({ key: "g", ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }, true)).toBeNull();
    const heard = vi.fn();
    document.addEventListener("keydown", heard);
    press("g");
    press("t");
    document.removeEventListener("keydown", heard);
    expect(view()).toBe("tasks");
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it("leaves typing, menus, boards and used keys alone", () => {
    document.body.innerHTML = '<input id="a"><div role="menu"><button id="b"></button></div><div class="kasten-board"><i id="c"></i></div>';
    for (const id of ["a", "b", "c"]) {
      expect(press("g", document.getElementById(id)!).defaultPrevented).toBe(false);
      press("t");
    }
    expect(view()).toBe("home");
  });

  it("is over after a while, on Escape, and swallows a letter that leads nowhere", () => {
    vi.useFakeTimers();
    press("g");
    vi.advanceTimersByTime(GO_WAIT_MS + 1);
    press("t");
    expect(view()).toBe("home");
    press("g");
    press("Escape");
    press("t");
    expect(view()).toBe("home");
    press("g");
    expect(press("x").defaultPrevented).toBe(true);
    expect(view()).toBe("home");
  });

  it("is off with the single letters", () => {
    usePrefs.getState().set({ singleKeys: false });
    press("g");
    press("t");
    expect(view()).toBe("home");
  });
});
