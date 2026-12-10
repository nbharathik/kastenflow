// The keyboard and typing flows that make a page feel fluid (1.2.5 section 4,
// P4 and P5): moving, indenting and leaving blocks, Markdown shortcuts, and
// turning a block into another kind without losing its text.

import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";

const editor = useTestEditor();

describe("P4: keyboard moves", () => {
  it("moves a block with Alt+Shift+Up and Down", () => {
    editor.open("One\n\nTwo\n\nThree\n").caret("Two");
    editor.press("ArrowUp", { altKey: true, shiftKey: true });
    expect(editor.save()).toBe("Two\n\nOne\n\nThree\n");
    editor.press("ArrowDown", { altKey: true, shiftKey: true });
    editor.press("ArrowDown", { altKey: true, shiftKey: true });
    expect(editor.save()).toBe("One\n\nThree\n\nTwo\n");
  });

  it("moves a list item among its siblings with Alt+Shift+Down", () => {
    editor.open("- a\n- b\n- c\n").caret("a");
    editor.press("ArrowDown", { altKey: true, shiftKey: true });
    expect(editor.save()).toBe("- b\n- a\n- c\n");
  });

  it("indents a list item with Tab and brings it back with Shift+Tab", () => {
    editor.open("- a\n- b\n").caret("b");
    editor.press("Tab");
    expect(editor.save()).toBe("- a\n  - b\n");
    editor.press("Tab", { shiftKey: true });
    expect(editor.save()).toBe("- a\n- b\n");
  });

  it("indents a to-do item with Tab", () => {
    editor.open("- [ ] a\n- [ ] b\n").caret("b");
    editor.press("Tab");
    expect(editor.save()).toBe("- [ ] a\n  - [ ] b\n");
  });

  it("leaves the list when Enter is pressed on an empty line", () => {
    editor.open("- a\n").caret("a", true);
    const items = () => editor.doc.firstChild!.childCount;
    editor.press("Enter");
    expect(items()).toBe(2);
    editor.press("Enter");
    expect(items()).toBe(1);
    expect(editor.doc.child(1).type.name).toBe("paragraph");
  });

  it("steps out one level on Enter in an empty nested item", () => {
    editor.open("- a\n  - b\n").caret("b", true);
    editor.press("Enter");
    editor.press("Enter");
    // The new line is a sibling of "a" now, no longer inside it.
    expect(editor.doc.firstChild!.childCount).toBe(2);
    expect(editor.doc.firstChild!.firstChild!.childCount).toBe(2);
  });
});

describe("P5: Markdown shortcuts and turn into", () => {
  it.each([
    ["# ", "# Hi\n"],
    ["## ", "## Hi\n"],
    ["- ", "- Hi\n"],
    ["1. ", "1. Hi\n"],
    ["[] ", "- [ ] Hi\n"],
  ])("typing %j at the start of a line makes the block", (marker, expected) => {
    editor.open("x\n").caret("x");
    editor.view.dispatch(editor.view.state.tr.delete(1, 2));
    editor.type(marker + "Hi");
    expect(editor.save()).toBe(expected);
  });

  it("makes a divider from --- and a code block from ```", () => {
    editor.open("x\n").caret("x");
    editor.view.dispatch(editor.view.state.tr.delete(1, 2));
    editor.type("---");
    expect(editor.types()).toContain("hr");
    editor.open("x\n").caret("x");
    editor.view.dispatch(editor.view.state.tr.delete(1, 2));
    editor.type("``` ");
    expect(editor.types()).toContain("code_block");
  });

  it("makes a toggle from > and keeps what is typed next inside it", () => {
    editor.open("x\n").caret("x");
    editor.view.dispatch(editor.view.state.tr.delete(1, 2));
    editor.type("> Hi");
    expect(editor.types()[0]).toBe("toggle");
    expect(editor.save()).toContain("Hi");
  });

  it("keeps bold and links when a line is turned into a heading and back", () => {
    const body = "A **bold** and [a link](https://example.com) line\n";
    editor.open(body).caret("A");
    editor.press("2", { ctrlKey: true, altKey: true });
    expect(editor.save()).toBe("## A **bold** and [a link](https://example.com) line\n");
    editor.press("0", { ctrlKey: true, altKey: true });
    expect(editor.save()).toBe(body);
  });
});
