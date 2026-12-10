// A to-do whose text starts with a space (typed, or left by an edit) is
// written as a to-do again, and reopens as one.

import { editorViewCtx } from "@milkdown/kit/core";
import { describe, expect, it } from "vitest";

import { findText, useTestEditor } from "../../../test/editor";

const editor = useTestEditor();

const checked = () => {
  const found: unknown[] = [];
  editor.doc.descendants((node) => {
    if (node.type.name === "list_item") found.push(node.attrs.checked);
  });
  return found;
};

describe("a to-do whose text starts with a space", () => {
  it("is saved as a to-do and reopens as one", () => {
    editor.open("* [ ] star task\n\n- [x] done task\n");
    expect(checked()).toEqual([false, true]);
    const view = editor.ctx.get(editorViewCtx);
    view.dispatch(view.state.tr.insertText(" ", findText(editor.doc, "star task")));
    const saved = editor.save();
    expect(saved).not.toMatch(/-\s{2,}\[/);
    expect(saved).toContain("[ ] star task");
    editor.open(saved);
    expect(checked()).toEqual([false, true]);
    expect(editor.doc.textContent).toContain("star task");
  });
});
