// The open file's text changed from outside, while the person types or an answer of the assistant waits.

import { history, undo as takeBack } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { describe, expect, it, vi } from "vitest";

import { applyAnswer, keep, reviewField, reviewOf, undo } from "../inline/review";
import { addEditorExtension } from "./extensions";
import { changedPart, replaceWith } from "./replace";
import { createState } from "./setup";

const editor = (doc: string) => new EditorView({ state: EditorState.create({ doc, extensions: [history(), reviewField] }) });

describe("changedPart", () => {
  it("is the one stretch that differs", () => {
    expect(changedPart("one\ntwo\n", "one\n2\ntwo\n")).toEqual({ from: 4, to: 4, insert: "2\n" });
    expect(changedPart("aaa", "aa")).toEqual({ from: 2, to: 3, insert: "" });
    expect(changedPart("same", "same")).toBeNull();
  });
});

describe("replaceWith", () => {
  it("keeps the caret in its word, and Ctrl+Z leaves what somebody else wrote", () => {
    const view = editor("first\nmine\n");
    view.dispatch({ changes: { from: 10, insert: "!" }, selection: { anchor: 11 } });
    replaceWith(view, "added\nfirst\nmine!\n");
    expect(view.state.sliceDoc(0, view.state.selection.main.head)).toBe("added\nfirst\nmine!");
    takeBack(view);
    expect(view.state.doc.toString()).toBe("added\nfirst\nmine\n");
  });

  it("leaves an answer that waits beside it to be kept or undone", () => {
    for (const [before, after] of [["new\nA\nold\nZ\n", "new\nA\nBETTER\nZ\n"], ["A\nold\nZ\nnew\n", "A\nBETTER\nZ\nnew\n"]] as const) {
      const view = editor("A\nold\nZ\n");
      applyAnswer(view, 2, 5, "BETTER");
      replaceWith(view, before);
      expect(view.state.doc.toString()).toBe(after);
      undo(view);
      expect(view.state.doc.toString()).toBe(before);
    }
  });

  it("takes back an answer to words that were changed", () => {
    const view = editor("A\nold\nZ\n");
    applyAnswer(view, 2, 5, "BETTER");
    replaceWith(view, "A\nother\nZ\n");
    expect(view.state.doc.toString()).toBe("A\nother\nZ\n");
    expect(reviewOf(view.state)).toBeNull();
  });
});

describe("an answer of the assistant", () => {
  it("is told to be saved only once it is kept", () => {
    const change = vi.fn();
    const withdraw = addEditorExtension(reviewField);
    const view = new EditorView({ state: createState("A\nold\nZ\n", () => ({ change, build: vi.fn(), save: vi.fn() }), "x") });
    withdraw();
    applyAnswer(view, 2, 5, "BETTER");
    expect(change).not.toHaveBeenCalled();
    view.dispatch({ changes: { from: 0, insert: "typed " } });
    expect(change).toHaveBeenLastCalledWith("typed A\nold\nZ\n");
    keep(view);
    expect(change).toHaveBeenLastCalledWith("typed A\nBETTER\nZ\n");
  });
});
