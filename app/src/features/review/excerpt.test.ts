import { describe, expect, it } from "vitest";

import { textChanges, textWith } from "../changes/text-changes";
import { excerptOf } from "./excerpt";

const BEFORE = "# Plan\n\nShort.\n\nMiddle one.\n\nMiddle two.\n\nMiddle three.\n\nLast line.\n";
const AFTER = BEFORE.replace("Short.", "Short, rewritten.").replace("Last line.\n", "Last line, changed.\n\nAnd a new one.\n");

describe("the part of a change shown on a card", () => {
  it("is the changed blocks with one block either side", () => {
    expect(excerptOf(textChanges(BEFORE, AFTER))).toEqual({
      before: "# Plan\n\nShort.\n\nMiddle one.\n\nMiddle three.\n\nLast line.\n",
      after: "# Plan\n\nShort, rewritten.\n\nMiddle one.\n\nMiddle three.\n\nLast line, changed.\n\nAnd a new one.\n",
    });
  });

  it("differs by the same changes as the whole", () => {
    const moved = "# Plan\n\nA paragraph that will move.\n\nOne.\n\nTwo.\n\nThree.\n\nFour.\n\nFive.\n";
    const there = "# Plan\n\nOne.\n\nTwo.\n\nThree.\n\nFour.\n\nA paragraph that will move.\n\nFive.\n";
    const { before, after } = excerptOf(textChanges(moved, there));
    expect(textChanges(before, after).changes.map(({ kind }) => kind)).toEqual(["moved"]);
  });

  it("is nothing for the same text", () => {
    expect(excerptOf(textChanges(BEFORE, BEFORE))).toEqual({ before: "", after: "" });
  });
});

describe("the text that keeps some changes of a proposal", () => {
  const keeping = (before: string, after: string, undone: number[]) => {
    const all = textChanges(before, after);
    return textWith(all, (change) => !undone.includes(all.changes.indexOf(change)));
  };

  it("is the proposed text itself, byte for byte, when nothing is undone", () => {
    expect(keeping(BEFORE, AFTER, [])).toBe(AFTER);
    expect(keeping("One\r\n", "One\r\nTwo\r\n", [])).toBe("One\r\nTwo\r\n");
  });

  it("gives back an undone change and keeps the others", () => {
    expect(keeping(BEFORE, AFTER, [0])).toBe(AFTER.replace("Short, rewritten.", "Short."));
    const all = textChanges(BEFORE, AFTER).changes.map((_, i) => i);
    expect(keeping(BEFORE, AFTER, all.slice(1))).toBe(BEFORE.replace("Short.", "Short, rewritten."));
    expect(keeping(BEFORE, AFTER, all)).toBe(BEFORE);
  });

  it("ends as it did when the last change is undone", () => {
    expect(keeping("A\n\nB\n", "A\n\nB\n\nC", [0])).toBe("A\n\nB\n");
    expect(keeping("A\n\nB", "A\n\nB\n\nC\n", [0])).toBe("A\n\nB");
  });

  it("keeps CRLF line ends", () => {
    const before = "One\r\n\r\nTwo\r\n\r\nMid\r\n\r\nThree\r\n";
    const after = "One\r\n\r\nTwo!\r\n\r\nMid\r\n\r\nThree!\r\n";
    expect(keeping(before, after, [0])).toBe("One\r\n\r\nTwo\r\n\r\nMid\r\n\r\nThree!\r\n");
  });
});
