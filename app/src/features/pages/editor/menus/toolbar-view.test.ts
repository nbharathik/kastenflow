// When the bar over picked words comes and goes, and where it stands.

import { TextSelection } from "@milkdown/kit/prose/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { findText, useTestEditor } from "../../../../test/editor";
import { placeToolbar, type Placing } from "./toolbar-place";

const editor = useTestEditor();
const bar = () => document.querySelector<HTMLElement>(".kasten-text-bar");
// What was asked for: without a layout there is no room to measure.
const shown = () => bar()?.dataset.show === "true";
const button = (key: string) => bar()!.querySelector<HTMLButtonElement>(`[data-toolbar-item="${key}"]`)!;

function pick(words: string) {
  const { view } = editor;
  const from = findText(editor.doc, words);
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, from + words.length)));
}

const pointer = (type: string) => document.body.dispatchEvent(new MouseEvent(type, { bubbles: true }));

beforeEach(() => {
  vi.useFakeTimers();
  const line = { left: 100, right: 100, top: 200, bottom: 220 };
  editor.open("Pack the tent. Check the poles.\n");
  vi.spyOn(editor.view, "coordsAtPos").mockReturnValue(line);
  vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(1000);
  vi.spyOn(document.documentElement, "clientHeight", "get").mockReturnValue(800);
  editor.view.focus();
  // Nothing is held from the test before.
  document.body.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape", bubbles: true }));
  vi.runAllTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the bar over picked words", () => {
  it("comes once the selection has been still for a moment", () => {
    pick("tent");
    vi.advanceTimersByTime(150);
    pick("the tent");
    vi.advanceTimersByTime(150);
    expect(shown()).toBe(false);
    vi.advanceTimersByTime(60);
    expect(shown()).toBe(true);
    expect(bar()!.getAttribute("role")).toBe("toolbar");
    expect([...bar()!.querySelectorAll("button")].filter((b) => b.tabIndex === 0)).toHaveLength(1);
  });

  it("waits while the pointer or a key is held", () => {
    pointer("pointerdown");
    pick("tent");
    vi.advanceTimersByTime(2000);
    expect(shown()).toBe(false);
    pointer("pointerup");
    vi.advanceTimersByTime(60);
    expect(shown()).toBe(true);

    editor.press("ArrowRight", { shiftKey: true, code: "ArrowRight" });
    pick("tent. Check");
    vi.advanceTimersByTime(2000);
    expect(shown()).toBe(false);
    document.body.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true }));
    vi.advanceTimersByTime(210);
    expect(shown()).toBe(true);
  });

  it("goes with Escape and keeps the words picked; the next Escape picks the block", () => {
    pick("tent");
    vi.advanceTimersByTime(210);
    editor.press("Escape", { code: "Escape" });
    expect(shown()).toBe(false);
    expect(editor.view.state.selection).toBeInstanceOf(TextSelection);
    document.body.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape", bubbles: true }));
    vi.advanceTimersByTime(1000);
    expect(shown()).toBe(false);
    editor.press("Escape", { code: "Escape" });
    expect(editor.view.state.selection).not.toBeInstanceOf(TextSelection);
  });

  it("stays while the words are made bold, and says so", () => {
    pick("tent");
    vi.advanceTimersByTime(210);
    expect(button("bold").getAttribute("aria-pressed")).toBe("false");
    button("bold").click();
    expect(editor.save()).toBe("Pack the **tent**. Check the poles.\n");
    expect(shown()).toBe(true);
    expect(button("bold").getAttribute("aria-pressed")).toBe("true");
    editor.view.dispatch(editor.view.state.tr.insertText("x"));
    expect(shown()).toBe(false);
  });

  it("is reached with Alt+F10, where the arrows move and Escape goes back", () => {
    pick("tent");
    editor.press("F10", { altKey: true });
    expect(shown()).toBe(true);
    const first = document.activeElement as HTMLElement;
    expect(first.dataset.toolbarItem).toBe("kasten-ai");
    first.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect((document.activeElement as HTMLElement).dataset.toolbarItem).toBe("kasten-explain");
    document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(shown()).toBe(false);
    expect(document.activeElement).toBe(editor.view.dom);
  });
});

describe("where it stands", () => {
  const box = (left: number, top: number) => ({ left, right: left, top, bottom: top + 20 });
  const base: Placing = { start: box(300, 200), end: box(400, 200), size: { width: 200, height: 36 }, bounds: { left: 0, top: 40, right: 1000, bottom: 800 } };

  it("is over the first line, or under the last where there is no room", () => {
    expect(placeToolbar(base)).toEqual({ side: "above", top: 156, left: 250 });
    expect(placeToolbar({ ...base, start: box(300, 60), end: box(400, 100) })).toMatchObject({ side: "below", top: 128 });
    // An end that is scrolled away has no room beside it, and words filling the pane have none at all.
    expect(placeToolbar({ ...base, start: box(300, -500), end: box(400, 500) })).toMatchObject({ side: "below" });
    expect(placeToolbar({ ...base, start: box(300, -500), end: box(400, 1500) })).toBeNull();
  });

  it("stays inside the pane", () => {
    expect(placeToolbar({ ...base, start: box(5, 200), end: box(20, 200) })?.left).toBe(8);
    expect(placeToolbar({ ...base, start: box(960, 200), end: box(990, 200) })?.left).toBe(792);
  });

  it("is never under the pointer", () => {
    expect(placeToolbar({ ...base, pointer: { x: 320, y: 170 } })).toMatchObject({ side: "below" });
    // No room below either: beside the pointer.
    const low = { ...base, bounds: { ...base.bounds, bottom: 240 } };
    expect(placeToolbar({ ...low, pointer: { x: 320, y: 170 } })).toMatchObject({ side: "above", left: 326 });
  });
});
