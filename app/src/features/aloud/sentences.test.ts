import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../test/editor";
import { setPlaces, markSentence, placeNow } from "./mark";
import { stopAloud } from "./player";
import { readPage } from "./read-page";
import { sentenceAt, sentencesOf } from "./sentences";
import { useAloud } from "./state";
import { fakeSpeech, voice } from "./test-speech";

const editor = useTestEditor();
const read = (body: string, only?: { from: number; to: number }) => {
  if (body) editor.open(body);
  return sentencesOf(editor.view.state.doc, { lang: "en", only });
};
const texts = (body: string) => read(body).map((s) => s.text);

describe("what a page says", () => {
  it("says headings, lists with their numbers and to-dos with their state", () => {
    expect(texts("# Trip\n\nPack now. Leave soon.\n\n- socks\n  - warm ones\n\n1. first\n2. second\n\n- [ ] buy tea\n- [x] find keys\n")).toEqual([
      "Trip", "Pack now.", "Leave soon.", "socks", "warm ones", "1: first", "2: second", "To do: buy tea", "Done: find keys",
    ]);
  });

  it("says a table row by row, each cell with the heading of its column", () => {
    expect(texts("| Name | Age |\n| --- | --- |\n| Ada | 36 |\n| Bo | |\n")).toEqual(["Name: Ada. Age: 36.", "Name: Bo."]);
    expect(texts("| Name | Age |\n| --- | --- |\n")).toEqual(["Name. Age."]);
  });

  it("says links by their text, pages by their name, formulas and code by a word, pictures by their words", () => {
    expect(texts("See [the plan](https://example.com/x) and [[area/Big trip|the trip]] or [[Tea]]. Here $a+b$ is.\n\n```js\nlet a;\n```\n\n$$\nx^2\n$$\n\n![A red bird](a.png)\n")).toEqual([
      "See the plan and the trip or Tea.", "Here formula is.", "Code, skipped.", "Formula.", "Image: A red bird",
    ]);
  });

  it("knows where each sentence stands", () => {
    const [first, second] = read("A **bold** start. Then [[Tea]] ends.\n");
    const { doc } = editor.view.state;
    expect(doc.textBetween(first!.from, first!.to)).toBe("A bold start.");
    expect(doc.textBetween(second!.from, second!.to, "", (n) => `<${n.attrs.value as string}>`)).toBe("Then <Tea> ends.");
  });

  it("begins where the caret is, and reads only what is picked", () => {
    const all = read("One two. Three four.\n\nFive.\n");
    expect(sentenceAt(all, 13)).toBe(1);
    expect(sentenceAt(all, 9999)).toBe(0);
    expect(read("", { from: 5, to: 15 }).map((s) => s.text)).toEqual(["two.", "Three"]);
  });

  it("reads words picked in one cell as they stand, and rows when more is picked", () => {
    read("| Name | Age |\n| --- | --- |\n| Ada B | 36 |\n");
    let at = 0;
    editor.view.state.doc.descendants((node, pos) => {
      if (node.text === "Ada B") at = pos;
    });
    expect(read("", { from: at, to: at + 3 }).map((s) => s.text)).toEqual(["Ada"]);
    expect(read("", { from: at, to: at + 12 }).map((s) => s.text)).toEqual(["Name: Ada B. Age: 36."]);
  });
});

describe("the mark in the page", () => {
  it("follows what is typed, and changes neither the page nor the caret", () => {
    const places = read("One. Two. Three.\n");
    const before = editor.view.state;
    setPlaces(editor.view, places);
    markSentence(editor.view, 1);
    const shown = () => [...editor.view.dom.querySelectorAll(".kasten-aloud-now")].map((e) => e.textContent).join("");
    expect(shown()).toBe("Two.");
    expect(editor.view.state.doc).toBe(before.doc);
    expect(editor.view.state.selection.eq(before.selection)).toBe(true);
    editor.view.dispatch(editor.view.state.tr.insertText("Zero. ", 1));
    expect(shown()).toBe("Two.");
    const place = placeNow(editor.view, 2)!;
    editor.view.dispatch(editor.view.state.tr.delete(place.from, place.to));
    expect(placeNow(editor.view, 2)).toBeNull();
    setPlaces(editor.view, []);
    expect(shown()).toBe("");
  });
});

describe("reading a page", () => {
  let speech: ReturnType<typeof fakeSpeech>;
  beforeEach(() => {
    speech = fakeSpeech([voice("Near", "en")]);
  });
  afterEach(() => {
    stopAloud();
    vi.unstubAllGlobals();
  });
  const marked = () => editor.view.dom.querySelector(".kasten-aloud-now")?.textContent;

  it("starts at the caret once it was put, and at the top before", () => {
    editor.open("One. Two.\n\nThree. Four.\n");
    editor.caret("Four");
    readPage({ view: editor.view, caretPut: () => false }, "here");
    expect(speech.now()).toBe("One.");
    readPage({ view: editor.view, caretPut: () => true }, "here");
    expect(speech.now()).toBe("Four.");
    expect(marked()).toBe("Four.");
    readPage({ view: editor.view, caretPut: () => true }, "start");
    expect(speech.now()).toBe("One.");
    speech.end();
    expect(marked()).toBe("Two.");
    stopAloud();
    expect(marked()).toBeUndefined();
  });

  it("says that there is nothing to read", () => {
    editor.open("");
    readPage({ view: editor.view, caretPut: () => true }, "start");
    expect(useAloud.getState().status).toBe("off");
  });
});
