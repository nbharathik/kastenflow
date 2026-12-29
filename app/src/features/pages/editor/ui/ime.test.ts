// Keys of an input method's composition are left alone by the editor's key
// handlers: Enter that confirms a word must not pick a menu item, end a title
// or move into the body.

import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { composing } from "./ime";
import { Popover } from "./popover";

const editor = useTestEditor();

const press = (target: EventTarget, init: KeyboardEventInit & { keyCode?: number }) => {
  const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
};

describe("a key of an input method's composition", () => {
  it("is told by isComposing or by key code 229", () => {
    expect(composing({ isComposing: true, keyCode: 13 })).toBe(true);
    expect(composing({ isComposing: false, keyCode: 229 })).toBe(true);
    expect(composing({ isComposing: false, keyCode: 13 })).toBe(false);
  });

  it("does not move a toggle's title into its body, while the same key outside a composition does", () => {
    editor.open("<details>\n<summary>Title</summary>\n\nInside.\n\n</details>\n");
    editor.caret("Title", true);
    editor.view.dom.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
    expect(press(editor.view.dom, { isComposing: true }).defaultPrevented).toBe(false);
    expect(press(editor.view.dom, { keyCode: 229 }).defaultPrevented).toBe(false);
    editor.view.dom.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true }));
    expect(editor.doc.firstChild!.childCount).toBe(2);
    expect(press(editor.view.dom, {}).defaultPrevented).toBe(true);
  });

  it("does not pick from a menu that owns the keyboard, nor keep the typing from the page", () => {
    const picked: string[] = [];
    const menu = new Popover([{ items: [{ key: "a", label: "A", onPick: () => void picked.push("a") }] }], { anchor: () => ({ left: 0, top: 0, right: 1, bottom: 1 }), ownKeys: true });
    const during = press(window, { isComposing: true });
    expect(during.defaultPrevented).toBe(false);
    expect(press(window, { keyCode: 229 }).defaultPrevented).toBe(false);
    expect(picked).toEqual([]);
    expect(menu.isOpen).toBe(true);
    expect(press(window, {}).defaultPrevented).toBe(true);
    expect(picked).toEqual(["a"]);
  });
});
