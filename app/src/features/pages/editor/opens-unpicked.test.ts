// Opening a page picks nothing in it. A page that ends with a picture, a line or a view had that block marked, with its tools over it,
// before anybody had touched the page.

import { NodeSelection, TextSelection } from "@milkdown/kit/prose/state";
import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../test/editor";

const editor = useTestEditor();
const VIEW = "<!-- view list -->\n\n- [[One]]\n\n<!-- /view -->\n";

const selection = () => editor.view.state.selection;
const marked = () => editor.view.dom.querySelectorAll(".ProseMirror-selectednode, .selected").length;
/** The line the caret is in. */
const line = () => (selection() instanceof TextSelection ? selection().$head.parent.textContent : null);

describe("a page that opens", () => {
  it.each([
    ["a picture", "![A view](assets/view.png)\n"],
    ["a line", "---\n"],
    ["a view", VIEW],
  ])("has nothing picked where it ends with %s", (_what, last) => {
    editor.open(`First\n\nBefore it\n\n${last}`);
    expect(selection()).not.toBeInstanceOf(NodeSelection);
    expect(marked()).toBe(0);
    expect(line()).toBe("Before it");

    editor.open(last);
    expect(selection()).not.toBeInstanceOf(NodeSelection);
    expect(marked()).toBe(0);
    expect(editor.save()).toBe(last);
  });

  it("has its caret in the words after the last block that has none, and at its end else", () => {
    editor.open("---\n\nAfter it\n");
    expect(line()).toBe("After it");
    editor.open("One\n\nTwo\n");
    expect(line()).toBe("Two");
  });

  it("keeps nothing that was picked in the page before it", () => {
    editor.open(`Words\n\n${VIEW}`);
    const at = editor.doc.child(0).nodeSize;
    editor.view.dispatch(editor.view.state.tr.setSelection(NodeSelection.create(editor.doc, at)));
    expect(marked()).toBe(1);
    editor.open(`Other\n\n${VIEW}`);
    expect(marked()).toBe(0);
  });

  it("takes writing under a page of blocks only", () => {
    editor.open(VIEW);
    editor.type("More");
    expect(editor.save()).toBe(`${VIEW}\nMore\n`);
  });
});

describe("a page whose file changed", () => {
  it("has nothing picked where its last words became a view", () => {
    editor.open("First\n\nLast\n");
    editor.show(`First\n\n${VIEW}`);
    expect(editor.save()).toBe(`First\n\n${VIEW}`);
    expect(marked()).toBe(0);
  });

  it("keeps what the person has picked", () => {
    editor.open(`First\n\n${VIEW}\nLast\n`);
    editor.view.dispatch(editor.view.state.tr.setSelection(NodeSelection.create(editor.doc, editor.doc.child(0).nodeSize)));
    editor.show(`First words\n\n${VIEW}\nLast\n`);
    expect(marked()).toBe(1);
  });
});
