// The lines under commented words: they follow the words as the page is typed
// in, go when the words do, and are never written into the page. An editor
// that is given another page forgets the first one's comments.

import { EditorState, TextSelection } from "@milkdown/kit/prose/state";
import { EditorView } from "@milkdown/kit/prose/view";
import { afterEach, describe, expect, it, vi } from "vitest";

import { findText, useTestEditor } from "../../../test/editor";
import { clearOf, linesOf } from "./comment-counts";
import { commentMarksOf, REST_MS, type Commented } from "./comment-marks";

const editor = useTestEditor();
const PAGE = "Book the guesthouse early.\n\nThen book the train.\n";
const on = (id: string, quote: string): Commented => ({ id, anchor: { section: "", nth: 1, quote } });
const marks = () => commentMarksOf(() => editor.view);
const lined = () => [...editor.view.dom.querySelectorAll(".kasten-comment-words")].map((el) => el.textContent);
const replace = (was: string, now: string) => {
  const at = findText(editor.doc, was);
  editor.view.dispatch(editor.view.state.tr.insertText(now, at, at + was.length));
};

afterEach(() => vi.useRealTimers());

describe("the lines under commented words", () => {
  it("follow the typing, and leave the page's text alone", () => {
    editor.open(PAGE);
    marks().show([on("a", "guesthouse"), on("b", "train")], () => {});
    expect(lined()).toEqual(["guesthouse", "train"]);
    expect(editor.save()).toBe(PAGE);
    editor.caret("Book").type("Please: ");
    expect(lined()).toEqual(["guesthouse", "train"]);
    editor.caret("guesthouse", true).type("s");
    expect(lined()).toEqual(["guesthouse", "train"]);
  });

  it("go when the words are gone, and come back with them once the typing rests", () => {
    vi.useFakeTimers();
    editor.open(PAGE);
    marks().show([on("a", "guesthouse")], () => {});
    replace("guesthouse", "");
    expect(lined()).toEqual([]);
    editor.caret("early").type("guesthouse ");
    expect(lined()).toEqual([]);
    vi.advanceTimersByTime(REST_MS);
    expect(lined()).toEqual(["guesthouse"]);
    // Words that are changed are no longer the ones the comment is about.
    replace("house", "room");
    vi.advanceTimersByTime(REST_MS);
    expect(lined()).toEqual([]);
  });

  it("are not drawn for words that cannot be told apart, or for the whole page", () => {
    editor.open("One day. One day.\n");
    marks().show([on("a", "day"), { id: "b", anchor: { section: "", nth: 1 } }], () => {});
    expect(lined()).toEqual([]);
  });

  it("are gone when the editor is given another page with the same words", () => {
    vi.useFakeTimers();
    editor.open(PAGE);
    marks().show([on("a", "guesthouse")], () => {});
    editor.open(PAGE);
    editor.caret("Book").type("x");
    vi.advanceTimersByTime(REST_MS);
    expect(lined()).toEqual([]);
  });

  it("are each view's own when one editor's plugins draw several pages", () => {
    editor.open(PAGE);
    marks().show([on("a", "guesthouse")], () => {});
    const { doc } = editor.view.state;
    const plugins = editor.view.state.plugins.filter((plugin) => (plugin as unknown as { key: string }).key.startsWith("KASTEN_COMMENT_MARKS"));
    expect(plugins).toHaveLength(1);
    const second = new EditorView(document.createElement("div"), { state: EditorState.create({ doc, plugins }) });
    const there = commentMarksOf(() => second);
    const linedThere = () => [...second.dom.querySelectorAll(".kasten-comment-words")].map((el) => el.textContent);
    expect(linedThere()).toEqual([]);
    there.show([on("b", "train")], () => {});
    expect(linedThere()).toEqual(["train"]);
    expect(lined()).toEqual(["guesthouse"]);
    second.destroy();
    marks().show([on("a", "early")], () => {});
    expect(lined()).toEqual(["early"]);
  });

  it("show the words picked for a new comment until they are let go", () => {
    editor.open(PAGE);
    editor.caret("Then");
    expect(marks().pick(400)).toMatchObject({ section: "", quote: "Then book the train." });
    expect(lined()).toEqual(["Then book the train."]);
    marks().look([]);
    expect(lined()).toEqual([]);
  });

  it("takes the block when only a line break is picked, as a double click past the end of a line does", () => {
    editor.open(PAGE);
    const end = findText(editor.doc, "early.") + "early.".length;
    editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.create(editor.doc, end, end + 2)));
    expect(marks().pick(400)).toMatchObject({ quote: "Book the guesthouse early." });
  });

  it("are gone through in the page's order, round its end", () => {
    editor.open(PAGE);
    marks().show([on("b", "train"), on("a", "guesthouse"), on("c", "guesthouse")], () => {});
    editor.caret("Book");
    expect(marks().go(1, [])).toEqual(["a", "c"]);
    expect(marks().go(1, [])).toEqual(["b"]);
    expect(marks().go(1, ["b"])).toEqual(["a", "c"]);
    expect(marks().go(-1, ["a", "c"])).toEqual(["b"]);
  });
});

describe("the counts in the margin", () => {
  it("are one for each line that is shown", () => {
    const tops: Record<number, number | null> = { 1: 100, 5: 102, 9: 40, 20: null };
    const spots = [1, 5, 9, 20].map((from) => ({ id: `c${from}`, from, to: from + 1 }));
    expect(linesOf(spots, (pos) => tops[pos]!)).toEqual([
      { top: 40, ids: ["c9"] },
      { top: 100, ids: ["c1", "c5"] },
    ]);
  });

  it("stand clear of an agent's name in the same margin", () => {
    expect(clearOf(100, [{ top: 122, bottom: 144 }, { top: 98, bottom: 118 }])).toBe(146);
    expect(clearOf(100, [{ top: 10, bottom: 30 }])).toBe(100);
  });
});
