import { describe, expect, it } from "vitest";

import { findAll, nearest, wholeText, type Row, type Rows } from "./find";

const COLS = 10;

/** A buffer as the emulator keeps it: `>` before a row says it goes on from the one above. A wide letter takes two cells. */
function buffer(...lines: string[]): Rows {
  const rows = lines.map((line): Row => {
    const isWrapped = line.startsWith(">");
    const cells: { chars: string; width: number }[] = [];
    for (const char of isWrapped ? line.slice(1) : line) {
      const wide = /\p{Script=Han}/u.test(char);
      cells.push({ chars: char, width: wide ? 2 : 1 });
      if (wide) cells.push({ chars: "", width: 0 });
    }
    while (cells.length < COLS) cells.push({ chars: "", width: 1 });
    const text = cells.map((c) => (c.width === 0 ? "" : c.chars || " ")).join("");
    return { isWrapped, length: COLS, getCell: (x) => cells[x] && { getWidth: () => cells[x]!.width, getChars: () => cells[x]!.chars }, translateToString: (trim) => (trim ? text.trimEnd() : text) };
  });
  return { length: rows.length, getLine: (y) => rows[y] };
}

describe("finding in a terminal", () => {
  it("finds every place, whatever the case", () => {
    expect(findAll(buffer("Note a", "no", "a NOTE"), "note", COLS)).toEqual([
      { row: 0, col: 0, cells: 4 },
      { row: 2, col: 2, cells: 4 },
    ]);
    expect(findAll(buffer("a"), "", COLS)).toEqual([]);
  });

  it("finds a word that a wrapped line breaks in two", () => {
    expect(findAll(buffer("see my not", ">ebook now"), "notebook", COLS)).toEqual([{ row: 0, col: 7, cells: 8 }]);
    expect(findAll(buffer("0123456789", ">abc"), "abc", COLS)).toEqual([{ row: 1, col: 0, cells: 3 }]);
  });

  it("counts wide letters as the two cells they take", () => {
    expect(findAll(buffer("漢字 note"), "note", COLS)).toEqual([{ row: 0, col: 5, cells: 4 }]);
    expect(findAll(buffer("漢字"), "字", COLS)).toEqual([{ row: 0, col: 2, cells: 2 }]);
  });

  it("starts from the last one in sight", () => {
    const matches = [2, 5, 9].map((row) => ({ row, col: 0, cells: 1 }));
    expect(nearest(matches, 6)).toBe(1);
    expect(nearest(matches, 1)).toBe(0);
  });

  it("copies a wrapped line as one, without the empty end", () => {
    expect(wholeText(buffer("0123456789", ">ab", "", "end", "", ""))).toBe("0123456789ab\n\nend");
  });
});
