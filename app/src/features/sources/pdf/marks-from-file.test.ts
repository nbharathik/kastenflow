import { describe, expect, it } from "vitest";

import type { Highlight } from "../../../lib/vault/types";
import { marksInFile, nearestColor } from "./marks-from-file";

const line = (str: string, y: number) => ({ str, dir: "ltr", width: str.length * 5, height: 10, transform: [10, 0, 0, 10, 72, y], fontName: "f", hasEOL: true });
/** Four corners, as pdf.js gives them. */
const quad = (x1: number, y1: number, x2: number, y2: number) => [x1, y2, x2, y2, x1, y1, x2, y1];

function pdf(...pages: { lines?: string[]; marks?: object[]; broken?: boolean }[]) {
  return {
    numPages: pages.length,
    getPage: async (n: number) => {
      const page = pages[n - 1]!;
      return {
        getAnnotations: async () => {
          if (page.broken) throw new Error("broken");
          return page.marks ?? [];
        },
        getTextContent: async () => ({ items: (page.lines ?? []).map((str, i) => line(str, 700 - 14 * i)), styles: {} }),
      };
    },
  } as never;
}
const have = (page: number, rects: Highlight["rects"], text: string): Highlight => ({ id: "a", page, rects, text, color: "yellow", comment: null, cardId: null, created: null, card: null });

describe("marks of other apps", () => {
  it("become highlights with their words, comment and nearest colour", async () => {
    const doc = pdf(
      { lines: ["one two three", "four five"], marks: [{ subtype: "Link", rect: [0, 0, 9, 9] }] },
      {
        lines: ["one two three", "four five"],
        marks: [
          { subtype: "Underline", quadPoints: quad(72, 683.8, 92, 693.8), color: [20, 60, 220], contentsObj: { str: "" } },
          { subtype: "Highlight", quadPoints: [...quad(92, 697.8, 137, 707.8), ...quad(72, 683.8, 92, 693.8)], color: [255, 240, 80], contentsObj: { str: "Look\rhere" } },
        ],
      },
    );
    expect(await marksInFile(doc, [])).toEqual([
      { page: 2, rects: [[92, 697.8, 137, 707.8], [72, 683.8, 92, 693.8]], text: "two three four", color: "yellow", comment: "Look\nhere" },
      { page: 2, rects: [[72, 683.8, 92, 693.8]], text: "four", color: "blue", comment: null },
    ]);
  });

  it("leaves out what is there already, twice in the file, or on no words", async () => {
    const mark = { subtype: "Highlight", quadPoints: quad(72, 697.8, 87, 707.8), color: null };
    const doc = pdf({ lines: ["one two three"], marks: [mark, { ...mark, subtype: "StrikeOut" }, { subtype: "Highlight", rect: [300, 300, 400, 320] }] });
    expect(await marksInFile(doc, [])).toHaveLength(1);
    expect(await marksInFile(doc, [have(1, [[71, 698, 88, 707]], "one")])).toEqual([]);
    // Other words on the same line are another mark.
    expect(await marksInFile(doc, [have(1, [[92, 697.8, 137, 707.8]], "two three")])).toHaveLength(1);
  });

  it("goes on after a page that cannot be read, and stops when told to", async () => {
    const mark = { subtype: "Highlight", quadPoints: quad(72, 697.8, 87, 707.8), contentsObj: { str: "one" } };
    // The marked words as the comment are no comment.
    expect(await marksInFile(pdf({ broken: true }, { lines: ["one two"], marks: [mark] }), [])).toMatchObject([{ page: 2, text: "one", comment: null }]);
    const stop = new AbortController();
    stop.abort();
    await expect(marksInFile(pdf({}), [], stop.signal)).rejects.toThrow();
  });

  it("knows the nearest colour", () => {
    expect([[255, 255, 0], [255, 130, 0], [0, 200, 80], [90, 200, 250], [150, 60, 220], [255, 0, 0], [255, 100, 180], [120, 120, 120]].map((c) => nearestColor(c))).toEqual(["yellow", "yellow", "green", "blue", "purple", "pink", "pink", "yellow"]);
    expect(nearestColor(null)).toBe("yellow");
  });
});
