// The citation chips and the page-link marks follow an edit by looking again
// only at the blocks it touched. What they hold afterwards must be what a look
// at the whole page would find, and a caret that moves between words must not
// make the citation chips draw again.

import { TextSelection } from "@milkdown/kit/prose/state";
import { describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../test/editor";
import { aloneMarks, aloneMarksOf } from "./blocks/alone";
import { citeState } from "./cite/decorate";
import { scanDoc } from "./cite/doc-groups";
import type { LinkProvider } from "./links";

const links: LinkProvider = { pages: () => [{ title: "Trip plan" }], open: vi.fn() };
const editor = useTestEditor({ links });

const BODY = "First [@alpha2020] line.\n\n[[Trip plan]]\n\n- a list with [@beta2021]\n\nPlain words.\n\n[A site](https://example.com)\n\nLast [see @gamma2022, p. 4].\n";

const sameGroups = () => {
  const held = citeState(editor.view.state)!.groups;
  expect(held).toEqual(scanDoc(editor.doc));
  return held;
};
const sameMarks = () => {
  const held = aloneMarksOf(editor.view.state)!.find().map((d) => [d.from, d.to]);
  expect(held).toEqual(aloneMarks(editor.doc).find().map((d) => [d.from, d.to]));
  return held;
};

describe("citation groups and page-link marks after an edit", () => {
  it("equal what a look at the whole page finds, after typing, deleting and joining blocks", () => {
    editor.open(BODY);
    expect(sameGroups()).toHaveLength(3);
    expect(sameMarks()).toHaveLength(2);

    // Typing before a citation moves it along; typing into one rewrites it.
    editor.caret("First", true);
    editor.type(" and more");
    sameGroups();
    editor.caret("alpha", true);
    editor.type("X");
    expect(sameGroups()[0]!.source).toBe("[@alphaX2020]");
    sameMarks();

    // Words joining a page link end its block mark; taking them out brings it back.
    const { view } = editor;
    const link = view.state.doc.child(1);
    expect(link.type.name).toBe("paragraph");
    const at = view.state.doc.child(0).nodeSize + link.nodeSize - 1;
    view.dispatch(view.state.tr.insertText(" tail", at));
    expect(sameMarks()).toHaveLength(1);
    view.dispatch(view.state.tr.delete(at, at + " tail".length));
    expect(sameMarks()).toHaveLength(2);

    // A block taken out takes its citation and its mark with it.
    view.dispatch(view.state.tr.delete(0, view.state.doc.child(0).nodeSize));
    expect(sameGroups()).toHaveLength(2);
    sameMarks();
  });

  it("draws the chips again only when the caret goes into or out of a citation", () => {
    editor.open(BODY);
    const { view } = editor;
    const before = citeState(view.state)!.decorations;
    // Between the words of a plain paragraph: nothing to draw again.
    editor.caret("Plain", true);
    expect(citeState(view.state)!.decorations).toBe(before);
    editor.caret("words", true);
    // Into a citation: its words show.
    editor.caret("alpha", true);
    const inside = citeState(view.state)!.decorations;
    expect(inside).not.toBe(before);
    // Moving inside the same citation keeps what is drawn.
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, view.state.selection.from + 1)));
    expect(citeState(view.state)!.decorations).toBe(inside);
    // Out again.
    editor.caret("Plain", true);
    expect(citeState(view.state)!.decorations).not.toBe(inside);
  });
});
