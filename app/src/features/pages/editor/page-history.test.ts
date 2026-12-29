// The page's undo as the window's undo asks for it: what is newer than a moment, and what is not.

import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../test/editor";
import { historyOf } from "./page-history";

const editor = useTestEditor();

describe("the page's history", () => {
  it("knows what was written after a moment, and after an undo past it", () => {
    editor.open("").type("one");
    const page = historyOf(editor.view);
    const mark = page.mark();
    expect(page.newer("undo", mark)).toBe(false);
    expect(page.newer("undo", undefined)).toBe(true);
    // At once, in the same line.
    editor.type("two");
    expect(page.newer("undo", mark)).toBe(true);
    while (page.newer("undo", undefined)) page.go("undo");
    expect(editor.doc.textContent).toBe("");
    expect(page.newer("redo", undefined)).toBe(true);
    // Fewer steps than at that moment, but written after it.
    editor.type("new");
    expect(page.newer("undo", mark)).toBe(true);
    expect(page.newer("redo", undefined)).toBe(false);
  });
});
