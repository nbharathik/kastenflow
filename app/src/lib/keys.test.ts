import { afterEach, describe, expect, it } from "vitest";

import { inFocusedPane, modKey, modalOpen } from "./keys";

const press = (key: string, init: KeyboardEventInit = {}) => new KeyboardEvent("keydown", { key, ...init });

afterEach(() => {
  document.body.innerHTML = "";
});

describe("window keys", () => {
  it("take Ctrl+L but not Ctrl+Shift+L or Ctrl+Alt+L", () => {
    expect(modKey(press("l", { ctrlKey: true }), "l")).toBe(true);
    expect(modKey(press("L", { metaKey: true }), "l")).toBe(true);
    expect(modKey(press("L", { ctrlKey: true, shiftKey: true }), "l")).toBe(false);
    expect(modKey(press("l", { ctrlKey: true, altKey: true }), "l")).toBe(false);
    expect(modKey(press("l"), "l")).toBe(false);
  });

  it("know when a dialog is open", () => {
    expect(modalOpen()).toBe(false);
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>';
    expect(modalOpen()).toBe(true);
  });

  it("belong to the focused pane, or to the only one", () => {
    document.body.innerHTML = '<div class="kasten-pane" id="a"><i id="x"></i></div><div class="kasten-pane is-focused"></div>';
    expect(inFocusedPane(document.getElementById("x"))).toBe(false);
    document.getElementById("a")!.classList.add("is-focused");
    expect(inFocusedPane(document.getElementById("x"))).toBe(true);
  });
});
