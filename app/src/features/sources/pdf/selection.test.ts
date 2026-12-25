import type { TextContent } from "pdfjs-dist/types/src/display/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Transform } from "./geometry";
import { completeParts, partOfWords, selectedText, selectionParts, wholeWords } from "./selection";
import { wordsOf } from "./words";

const HEIGHT = 800;
const plain = (): Transform => [1, 0, 0, -1, 0, HEIGHT];

/** Pages as the reader draws them: a `|` is where one piece ends, a new line a <br>. */
function draw(...pages: string[]): HTMLElement {
  const sheet = document.createElement("div");
  sheet.innerHTML = pages
    .map((page, i) => {
      const lines = page.split("\n").map((line) => (line ? line.split("|").map((s) => `<span role="presentation">${s}</span>`).join("") : ""));
      return `<div class="kasten-pdf-page" data-page="${i + 1}"><canvas></canvas><div class="textLayer"><span class="markedContent">${page ? lines.join('<br role="presentation">') : ""}</span></div><span class="number">${i + 1}</span></div>`;
    })
    .join("");
  document.body.append(sheet);
  return sheet;
}
const node = (sheet: HTMLElement, words: string): Text => {
  const walker = document.createTreeWalker(sheet, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if ((n as Text).data.includes(words)) return n as Text;
  throw new Error(words);
};
/** From the start of one stretch of words to the end of another. */
function pick(sheet: HTMLElement, from: string, to: string): Range {
  const range = document.createRange();
  range.setStart(node(sheet, from), node(sheet, from).data.indexOf(from));
  range.setEnd(node(sheet, to), node(sheet, to).data.indexOf(to) + to.length);
  return range;
}

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const page = this.classList.contains("kasten-pdf-page");
    return { left: 0, top: 0, right: page ? 600 : 0, bottom: page ? HEIGHT : 0, width: page ? 600 : 0, height: page ? HEIGHT : 0 } as DOMRect;
  });
  // Each text is a line of its own, by its place among them.
  Range.prototype.getClientRects = function (this: Range) {
    const all = [...document.querySelectorAll(".textLayer span span")];
    const top = 100 + 20 * all.indexOf(this.startContainer.parentElement!);
    return [{ left: 50 + this.startOffset * 5, right: 50 + this.endOffset * 5, top, bottom: top + 10, width: (this.endOffset - this.startOffset) * 5, height: 10 }] as unknown as DOMRectList;
  };
});
afterEach(() => {
  document.body.replaceChildren();
  delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
  vi.restoreAllMocks();
});

describe("a selection over the pages", () => {
  it("has a space at each line's end and split words joined", () => {
    const sheet = draw("written for the dev vault.\nAbstract\nNotes are an exam-\nple of |it all");
    expect(selectionParts(pick(sheet, "dev vault", "it all"), sheet, plain).map((p) => p.text)).toEqual(["dev vault. Abstract Notes are an example of it all"]);
  });

  it("gives the boxes of what was picked", () => {
    const sheet = draw("one two\nthree");
    expect(selectionParts(pick(sheet, "two", "thr"), sheet, plain)[0]!.rects).toEqual([
      [70, 690, 85, 700],
      [50, 670, 65, 680],
    ]);
  });

  it("gives every page it covers its part, those between whole", () => {
    const sheet = draw("the foot of\nthe first", "all of\nthe second", "and the head\nof the third");
    const parts = selectionParts(pick(sheet, "first", "head"), sheet, plain);
    expect(parts.map((p) => [p.page, p.text])).toEqual([
      [1, "first"],
      [2, "all of the second"],
      [3, "and the head"],
    ]);
    expect(selectedText(pick(sheet, "first", "head"), sheet)).toBe("first all of the second and the head");
  });

  it("has a word split over two pages whole in one of them, and both halves marked", () => {
    const read = (from: string, to: string, ...pages: string[]) => {
      const sheet = draw(...pages);
      const range = pick(sheet, from, to);
      const found = selectionParts(range, sheet, plain);
      const whole = wholeWords(found);
      expect(whole.map((p) => p.rects)).toEqual(found.map((p) => p.rects));
      const words = selectedText(range, sheet);
      sheet.remove();
      return [whole.map((p) => p.text), words];
    };
    expect(read("this is", "it all", "this is an exam-", "ple, of it all")).toEqual([["this is an example,", "of it all"], "this is an example, of it all"]);
    // Nothing else on the second page: the word goes there.
    expect(read("this is", "ple", "this is an exam-", "ple")).toEqual([["this is an", "example"], "this is an example"]);
    // Hyphens that belong to the words stay.
    expect(read("a self", "one", "a self-", "taught one")).toEqual([["a self-taught", "one"], "a self-taught one"]);
    expect(read("both pre", "war", "both pre-", "and post-war")).toEqual([["both pre-", "and post-war"], "both pre- and post-war"]);
    expect(read("the end", "Next", "the end.", "Next")).toEqual([["the end.", "Next"], "the end. Next"]);
  });

  it("gives no part for a page it only touches", () => {
    const sheet = draw("a paragraph", "the next page");
    const range = pick(sheet, "a paragraph", "a paragraph");
    range.setEnd(sheet.querySelector('[data-page="2"]')!, 0);
    expect(selectionParts(range, sheet, plain).map((p) => p.page)).toEqual([1]);
    range.setEnd(node(sheet, "the next page"), 0);
    expect(selectionParts(range, sheet, plain).map((p) => p.page)).toEqual([1]);
  });

  it("reads the pages between that are not drawn", async () => {
    const sheet = draw("the first", "", "", "the last");
    const parts = selectionParts(pick(sheet, "first", "the last"), sheet, plain);
    expect(parts.map((p) => p.page)).toEqual([1, 4]);
    const line = (str: string, y: number) => ({ str, dir: "ltr", width: str.length * 5, height: 10, transform: [10, 0, 0, 10, 72, y], fontName: "f", hasEOL: true });
    const doc = { numPages: 4, getPage: async (n: number) => ({ getTextContent: async () => ({ items: n === 2 ? [line("a page be-", 700), line("tween", 686)] : [], styles: {} }) }) } as never;
    const all = await completeParts(doc, parts, 1, 4);
    // Page 3 has no words at all.
    expect(all.map((p) => [p.page, p.text])).toEqual([
      [1, "first"],
      [2, "a page between"],
      [4, "the last"],
    ]);
    expect(all[1]!.rects).toHaveLength(2);
  });

  it("follows the layer when it is drawn again", () => {
    const sheet = draw("before");
    expect(selectedText(pick(sheet, "before", "before"), sheet)).toBe("before");
    sheet.querySelector(".textLayer")!.innerHTML = "<span>after</span>";
    expect(selectedText(pick(sheet, "after", "after"), sheet)).toBe("after");
  });

  it("makes a part of a stretch of a page's words", () => {
    const words = wordsOf({ items: [{ str: "one two", dir: "ltr", width: 35, height: 10, transform: [10, 0, 0, 10, 72, 700], fontName: "f", hasEOL: false }], styles: {}, lang: null } as unknown as TextContent);
    expect(partOfWords(words, 5, 4, 7)).toMatchObject({ page: 5, text: "two" });
  });
});
