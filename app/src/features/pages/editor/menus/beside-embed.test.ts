// An embed on a line of its own stays one: what is written beside it goes on a
// line above or below, and Backspace and Delete at its edge pick it first.

import { NodeSelection, TextSelection } from "@milkdown/kit/prose/state";
import { describe, expect, it, vi } from "vitest";

import { findText, useTestEditor } from "../../../../test/editor";
import type { LinkProvider } from "../links";
import { placeEmbed } from "./embed-spot";
import { focusAt, focusStart } from "./focus";

const links: LinkProvider = { pages: () => [{ title: "Trip plan" }], open: vi.fn(), embed: () => null };
const editor = useTestEditor({ links });

/** Where the first page link of the page starts. */
function link(): number {
  let at = -1;
  editor.doc.descendants((node, pos) => {
    if (at < 0 && node.type.name === "wiki_link") at = pos;
    return at < 0;
  });
  return at;
}
const caretAt = (pos: number) => editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.create(editor.doc, pos)));
/** A letter as the browser sends it, before it writes it itself. */
function key(letter: string): boolean {
  const event = new KeyboardEvent("keypress", { key: letter, charCode: letter.charCodeAt(0), bubbles: true, cancelable: true });
  editor.view.dom.dispatchEvent(event);
  return event.defaultPrevented;
}
const open = (body: string, at: "before" | "after") => {
  editor.open(body);
  caretAt(link() + (at === "after" ? 1 : 0));
};
const picked = () => {
  const { selection } = editor.view.state;
  return selection instanceof NodeSelection ? selection.node.firstChild?.attrs.value : null;
};

const PAGE = "Top\n\n![[Trip plan]]\n\nAfter\n";

describe("writing beside an embed on a line of its own", () => {
  it("goes on a line above it or below it, and one undo takes it back", () => {
    for (const [at, body] of [
      ["before", "Top\n\nx\n\n![[Trip plan]]\n\nAfter\n"],
      ["after", "Top\n\n![[Trip plan]]\n\nx\n\nAfter\n"],
    ] as const) {
      open(PAGE, at);
      expect(key("x")).toBe(true);
      expect(editor.save()).toBe(body);
      expect(editor.press("z", { ctrlKey: true }).save()).toBe(PAGE);
    }
  });

  it("uses the empty line that is there", () => {
    open(PAGE, "after");
    editor.press("Enter");
    caretAt(link() + 1);
    key("x");
    expect(editor.types()).toEqual(["paragraph", "paragraph", "paragraph", "paragraph"]);
    expect(editor.save()).toBe("Top\n\n![[Trip plan]]\n\nx\n\nAfter\n");
  });

  it("keeps the typing rules and menus: a dash and a space begin a list", () => {
    open(PAGE, "after");
    key("-");
    editor.type(" item");
    expect(editor.save()).toBe("Top\n\n![[Trip plan]]\n\n- item\n\nAfter\n");
  });

  it("takes letters that come without a key, a paste and a picked embed too", () => {
    open(PAGE, "after");
    const typed = new InputEvent("beforeinput", { inputType: "insertText", data: "x", bubbles: true, cancelable: true });
    editor.view.dom.dispatchEvent(typed);
    expect(typed.defaultPrevented).toBe(true);
    expect(editor.save()).toBe("Top\n\n![[Trip plan]]\n\nx\n\nAfter\n");

    open(PAGE, "before");
    const clipboardData = { files: [], types: ["text/plain"], getData: (type: string) => (type === "text/plain" ? "pasted" : "") };
    editor.view.dom.dispatchEvent(Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData }));
    expect(editor.save()).toBe("Top\n\npasted\n\n![[Trip plan]]\n\nAfter\n");

    editor.open(PAGE);
    editor.view.dispatch(editor.view.state.tr.setSelection(NodeSelection.create(editor.doc, link())));
    expect(editor.type("x").save()).toBe("Top\n\n![[Trip plan]]\n\nx\n\nAfter\n");
  });

  it("is left to the browser in a text, in a list and after a page link", () => {
    for (const body of ["See ![[Trip plan]]\n", "- ![[Trip plan]]\n", "[[Trip plan]]\n"]) {
      open(body, "after");
      expect(key("x")).toBe(false);
    }
  });

  it("is not lost before a page link that is all its line holds", () => {
    open("[[Trip plan]]\n", "before");
    expect(key("x")).toBe(true);
    expect(editor.save()).toBe("x[[Trip plan]]\n");
  });
});

describe("an embed put on the page", () => {
  it("has the caret on the line after it, and on its own line when another embed is right below", () => {
    editor.open("Top\n\nAfter\n");
    placeEmbed(editor.view, 4, "Trip plan");
    expect(editor.type("x").save()).toBe("Top\n\n![[Trip plan]]\n\nxAfter\n");

    editor.open("Top\n\n![[Trip plan]]\n").caret("Top", true);
    editor.press("Enter");
    placeEmbed(editor.view, editor.view.state.selection.from, "Other");
    expect(editor.types()).toEqual(["paragraph", "paragraph", "paragraph"]);
    expect(editor.view.state.selection.$from.nodeBefore?.attrs.value).toBe("Other");
    key("x");
    expect(editor.save()).toBe("Top\n\n![[Other]]\n\nx\n\n![[Trip plan]]\n");
  });
});

describe("the keys beside an embed on a line of its own", () => {
  it("Enter makes a line to write on, above it or below it", () => {
    open(PAGE, "before");
    expect(editor.press("Enter").type("x").save()).toBe("Top\n\nx\n\n![[Trip plan]]\n\nAfter\n");
    open(PAGE, "after");
    expect(editor.press("Enter", { shiftKey: true }).type("x").save()).toBe("Top\n\n![[Trip plan]]\n\nx\n\nAfter\n");
  });

  it("Backspace after it and Delete before it pick it, and take it out with the next press", () => {
    open(PAGE, "after");
    expect(editor.press("Backspace").save()).toBe(PAGE);
    expect(picked()).toBe("Trip plan");
    expect(editor.press("Backspace").save()).toBe("Top\n\nAfter\n");
    open(PAGE, "before");
    expect(editor.press("Delete").save()).toBe(PAGE);
    expect(picked()).toBe("Trip plan");
  });

  it("do not join the text beside it to its line", () => {
    editor.open(PAGE).caret("After");
    expect(editor.press("Backspace").save()).toBe(PAGE);
    expect(picked()).toBe("Trip plan");
    editor.open(PAGE).caret("Top", true);
    expect(editor.press("Delete").save()).toBe(PAGE);
    expect(picked()).toBe("Trip plan");
    editor.open("- one\n\n![[Trip plan]]\n").caret("one", true);
    expect(editor.press("Delete").save()).toBe("- one\n\n![[Trip plan]]\n");
    expect(picked()).toBe("Trip plan");
  });

  it("take an empty line beside it away first", () => {
    open(PAGE, "after");
    editor.press("Enter").press("Backspace");
    expect(editor.types()).toEqual(["paragraph", "paragraph", "paragraph"]);
    expect(picked()).toBe("Trip plan");
  });

  it("away from it go on into the text", () => {
    open(PAGE, "before");
    expect(editor.press("Backspace").type("x").save()).toBe("Topx\n\n![[Trip plan]]\n\nAfter\n");
    open(PAGE, "after");
    expect(editor.press("Delete").type("x").save()).toBe("Top\n\n![[Trip plan]]\n\nxAfter\n");
  });
});

describe("from the title into the page", () => {
  const TABLE = "| a | b |\n| - | - |\n| 1 | 2 |\n";

  it("Enter goes to the first text, and above a page that begins with something else on a line of its own", () => {
    for (const body of ["Text\n", "# Plan\n", "- item\n"]) {
      editor.open(body);
      const blocks = editor.types();
      focusStart(editor.view, true);
      expect(editor.types()).toEqual(blocks);
      expect(editor.view.state.selection.$from.parentOffset).toBe(0);
    }
    for (const body of [PAGE.slice(5), "[[Trip plan]]\n", "---\n\nAfter\n", "$$\nx\n$$\n", "```\ncode\n```\n", TABLE]) {
      editor.open(body);
      focusStart(editor.view, true);
      expect(editor.save()).toBe(body);
      expect(editor.type("x").save()).toBe(`x\n\n${body}`);
    }
  });

  it("Down picks what has no text, and changes nothing", () => {
    editor.open(PAGE.slice(5));
    focusStart(editor.view);
    expect(picked()).toBe("Trip plan");
    expect(editor.types()).toHaveLength(2);
    editor.open("Text\n");
    focusStart(editor.view);
    expect(editor.type("x").save()).toBe("xText\n");
  });

  it("a click left of an embed puts the caret after it, where it can be seen", () => {
    editor.open(PAGE);
    const { view } = editor;
    const hit = view.posAtCoords;
    const box = view.dom.getBoundingClientRect;
    view.dom.getBoundingClientRect = () => ({ top: 0, bottom: 400, left: 0, right: 400, width: 400, height: 400, x: 0, y: 0, toJSON: () => ({}) });
    view.posAtCoords = (() => ({ pos: link(), inside: -1 })) as never;
    try {
      focusAt(view, 10, 10);
    } finally {
      view.posAtCoords = hit;
      view.dom.getBoundingClientRect = box;
    }
    expect(view.state.selection.from).toBe(link() + 1);
    expect(findText(editor.doc, "After")).toBeGreaterThan(link());
  });
});

it("lets Tab go on to what the embed holds, and keeps it in the page beside text", () => {
  const tab = () => {
    const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    editor.view.dom.dispatchEvent(event);
    return event.defaultPrevented;
  };
  open(PAGE, "before");
  expect(tab()).toBe(false);
  editor.caret("After");
  expect(tab()).toBe(true);
});
