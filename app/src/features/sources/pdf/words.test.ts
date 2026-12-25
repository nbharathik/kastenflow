import type { TextContent, TextItem } from "pdfjs-dist/types/src/display/api";
import { describe, expect, it, vi } from "vitest";

import { readWords, rectsOf, textInRects, wordsOf } from "./words";

/** A piece as pdf.js gives it: 10 points high, 5 points a letter. */
const piece = (str: string, x: number, y: number, more: Partial<TextItem> & { size?: number } = {}): TextItem => {
  const { size = 10, ...rest } = more;
  return { str, dir: "ltr", width: (str.length * size) / 2, height: size, transform: [size, 0, 0, size, x, y], fontName: "f", hasEOL: false, ...rest } as TextItem;
};
/** The empty piece pdf.js puts where a line ends and the font changes. */
const end = (x: number, y: number) => piece("", x, y, { width: 0, height: 0, hasEOL: true });
const content = (...items: unknown[]) => ({ items, styles: {}, lang: null }) as unknown as TextContent;
/** Lines under one another from the top. */
const lines = (...rows: string[]) => content(...rows.map((row, i) => piece(row, 72, 700 - 14 * i, { hasEOL: i < rows.length - 1 })));
const text = (c: TextContent) => wordsOf(c).text;

describe("the words of a page", () => {
  it("gives a line's end one space, whichever way pdf.js says it", () => {
    expect(text(lines("Notes are worth", "most when found "))).toBe("Notes are worth most when found");
    expect(text(content(piece("dev vault.", 72, 700), end(72, 680), piece("Abstract", 72, 680), end(72, 660), piece("Notes", 72, 660)))).toBe("dev vault. Abstract Notes");
    expect(text(lines("with a space ", " and one more"))).toBe("with a space and one more");
  });

  it("joins a word split at a line's end", () => {
    expect(text(lines("an exam-", "ple of it"))).toBe("an example of it");
    expect(text(lines("an exam\u00ad", "ple of it"))).toBe("an example of it");
    expect(text(lines("an exam\u2010", "ple of it"))).toBe("an example of it");
    expect(text(lines("an exam- ", "ple of it"))).toBe("an example of it");
  });

  it("keeps the hyphen of a word that has one", () => {
    expect(text(lines("the ice-", "core and the ice-core again"))).toBe("the ice-core and the ice-core again");
    expect(text(lines("a state-of-", "the-art tool"))).toBe("a state-of-the-art tool");
    expect(text(lines("an e-", "mail, a well-", "known one"))).toBe("an e-mail, a well-known one");
    expect(text(lines("Anglo-", "Saxon, 1990-", "2000"))).toBe("Anglo-Saxon, 1990-2000");
    expect(text(lines("pre-", "and post-war"))).toBe("pre- and post-war");
    expect(text(lines("a dash -", "and more"))).toBe("a dash - and more");
    expect(text(lines("soft\u00adhyphen drawn in a line"))).toBe("soft-hyphen drawn in a line");
  });

  it("puts nothing between pieces that touch, and a space where there is a gap", () => {
    expect(text(content(piece("V", 72, 700), piece("ault", 76, 700)))).toBe("Vault");
    expect(text(content(piece("bold", 72, 700), piece("word", 97, 700)))).toBe("bold word");
    // A raised number, even when a line is said to end before it.
    expect(text(content(piece("E = mc", 72, 700), end(102, 704), piece("2", 102, 704, { size: 6 }), piece(" is", 105, 700)))).toBe("E = mc2 is");
    // A big first letter.
    expect(text(content(piece("T", 72, 680, { size: 30 }), piece("he note", 90, 700)))).toBe("The note");
  });

  it("goes from one column to the next with a space", () => {
    const page = content(piece("left foot", 72, 100), piece("right top", 320, 700));
    expect(text(page)).toBe("left foot right top");
    expect(text(content(piece("on the right", 320, 700), piece("on the left", 72, 700)))).toBe("on the right on the left");
  });

  it("spells ligatures out and joins lines of Chinese and Japanese", () => {
    const words = wordsOf(lines("a ﬁne ﬂow"));
    expect(words.text).toBe("a fine flow");
    expect(words.offset[2]).toBe(2);
    expect(words.offset[3]).toBe(2);
    expect(text(lines("知識は力", "である。"))).toBe("知識は力である。");
    expect(text(lines("知識は", "Zettel"))).toBe("知識は Zettel");
  });

  it("keeps writing from right to left in the order it is read", () => {
    const row = content(piece("שלום", 300, 700, { dir: "rtl" }), piece(" ", 295, 700, { dir: "rtl" }), piece("עולם", 275, 700, { dir: "rtl", hasEOL: true }), piece("טוב", 305, 686, { dir: "rtl" }));
    const words = wordsOf(row);
    expect(words.text).toBe("שלום עולם טוב");
    // The first letter is at the right.
    expect(rectsOf(words, 0, 1)[0]![2]).toBe(320);
  });

  it("knows for every character where it came from", () => {
    const words = wordsOf(lines("an exam-", "ple of it"));
    for (let i = 0; i < words.text.length; i++) {
      const n = words.item[i]!;
      if (n >= 0) expect(words.items[n]!.str[words.offset[i]!]).toBe(words.text[i]);
    }
  });

  it("reads a page whose pieces have no place", () => {
    expect(text(content({ str: "Only words." }, { type: "beginMarkedContent" }))).toBe("Only words.");
  });
});

describe("boxes and words", () => {
  const page = wordsOf(content(piece("one two three", 72, 700, { hasEOL: true }), piece("four five", 72, 686), piece("other column", 320, 700)));

  it("gives one box a line, and none across a gutter", () => {
    const rects = rectsOf(page, 0, page.text.length);
    expect(rects).toEqual([
      [72, 697.8, 137, 707.8],
      [72, 683.8, 117, 693.8],
      [320, 697.8, 380, 707.8],
    ]);
  });

  it("reads back what its own boxes cover", () => {
    for (const quote of ["two three four", "five", "three four five other", "one"]) {
      const from = page.text.indexOf(quote);
      expect(textInRects(page, rectsOf(page, from, from + quote.length))).toBe(quote);
    }
  });

  it("takes whole words, and leaves the other column alone", () => {
    expect(textInRects(page, [[72, 696, 122, 709]])).toBe("one two");
    expect(textInRects(page, [[60, 680, 200, 709]])).toBe("one two three four five");
    expect(textInRects(page, [])).toBe("");
  });

  it("follows text that runs up the page", () => {
    const up = wordsOf(content({ ...piece("on the side", 40, 100), transform: [0, 10, -10, 0, 40, 100] }));
    expect(rectsOf(up, 0, 11)).toEqual([[32.2, 100, 42.2, 155]]);
    expect(textInRects(up, rectsOf(up, 3, 6))).toBe("the");
  });
});

describe("reading pages", () => {
  it("reads a page once, and again after a failure", async () => {
    const getPage = vi.fn(async (n: number) => {
      if (getPage.mock.calls.length === 1) throw new Error("not now");
      return { getTextContent: async () => lines(`page ${n}`) };
    });
    const doc = { getPage } as never;
    await expect(readWords(doc, 3)).rejects.toThrow("not now");
    expect((await readWords(doc, 3)).text).toBe("page 3");
    expect(await readWords(doc, 3)).toBe(await readWords(doc, 3));
    expect(getPage).toHaveBeenCalledTimes(2);
  });
});
