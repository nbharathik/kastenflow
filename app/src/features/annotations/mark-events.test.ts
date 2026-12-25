// Keys in the text of a page kept from the web: with words selected 1 to 5
// highlight them and never type over them.

import { TextSelection } from "@milkdown/kit/prose/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { findText, useTestEditor } from "../../test/editor";
import { usePrefs } from "../workspace/prefs";
import type { Words } from "./anchor";
import { registerHighlighter } from "./highlight-registry";
import { setPainted } from "./paint";

const editor = useTestEditor();
const add = vi.fn(async (_words: Words, _color: string) => true);
const open = vi.fn();
const undo = vi.fn((_way: "undo" | "redo") => false);
let forget = () => {};

function capture(): void {
  forget = registerHighlighter({
    dom: document.body,
    path: "inbox/a.md",
    highlight: async () => true,
    words: () => {
      const { from, to, empty } = editor.view.state.selection;
      return empty ? null : ({ from, to, quote: editor.doc.textBetween(from, to), prefix: "", suffix: "" } as Words);
    },
    add,
    open,
    atCaret: () => null,
    undo,
  });
}

function select(text: string): void {
  const from = findText(editor.doc, text);
  editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.create(editor.view.state.doc, from, from + text.length)));
  editor.view.focus();
}

/** Whether the key was taken, so that the browser types nothing. */
function press(key: string, init: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  editor.view.dom.dispatchEvent(event);
  return event.defaultPrevented;
}

const PAGE = "Pack the tent. Check the poles.\n";

beforeEach(() => {
  for (const mock of [add, open, undo]) mock.mockClear();
  usePrefs.setState({ singleKeys: true });
  localStorage.clear();
  editor.open(PAGE);
  capture();
});
afterEach(() => forget());

describe("the colour keys on a page kept from the web", () => {
  it("highlight the selected words, type nothing, and let go of them", () => {
    select("Check the poles.");
    expect(press("2")).toBe(true);
    expect(add.mock.calls.map(([words, color]) => [words.quote, color])).toEqual([["Check the poles.", "green"]]);
    expect(editor.save()).toBe(PAGE);
    expect(editor.view.state.selection.empty).toBe(true);
    // Held on, the key does not start typing.
    expect(press("2", { repeat: true })).toBe(true);
    expect(add).toHaveBeenCalledTimes(1);
    // Pressed anew it is a letter like any other.
    editor.view.dom.dispatchEvent(new KeyboardEvent("keyup", { key: "2", bubbles: true }));
    expect(press("2")).toBe(false);
  });

  it("are letters without a selection, for other digits, while composing, and on a page of one's own", () => {
    editor.caret("Check");
    editor.view.focus();
    expect(press("1")).toBe(false);
    select("tent");
    expect(press("6")).toBe(false);
    expect(press("1", { isComposing: true })).toBe(false);
    expect(press("1", { ctrlKey: true })).toBe(false);
    forget();
    expect(press("1")).toBe(false);
    expect(add).not.toHaveBeenCalled();
  });

  it("need Alt where single letters are turned off, whatever Alt makes the key type", () => {
    usePrefs.setState({ singleKeys: false });
    select("tent");
    expect(press("3")).toBe(false);
    expect(press("£", { altKey: true, code: "Digit3" })).toBe(true);
    expect(add.mock.calls[0]![1]).toBe("blue");
  });
});

describe("a highlight in the text", () => {
  it("opens from Alt+Enter with the caret in it, and from a click", () => {
    setPainted(editor.view, [{ id: "h1", color: "pink", anchor: { quote: "the poles" } }]);
    editor.caret("tent");
    expect(press("Enter", { altKey: true })).toBe(false);
    editor.caret("poles");
    expect(press("Enter", { altKey: true })).toBe(true);
    expect(open).toHaveBeenLastCalledWith("h1");
    document.getSelection()?.removeAllRanges();
    editor.view.dom.querySelector("[data-highlight]")!.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 5, clientY: 6 }));
    expect(open).toHaveBeenLastCalledWith("h1", { x: 5, y: 6 });
  });

  it("goes back with Ctrl+Z only when it was the last thing done", () => {
    undo.mockReturnValueOnce(true);
    expect(press("z", { ctrlKey: true })).toBe(true);
    expect(undo).toHaveBeenCalledWith("undo");
    press("z", { ctrlKey: true, shiftKey: true });
    expect(undo).toHaveBeenLastCalledWith("redo");
  });
});
