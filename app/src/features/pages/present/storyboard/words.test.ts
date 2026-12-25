import { describe, expect, it } from "vitest";

import { addLine, indentLine, joinLine, numbersOf, pastedLines, pieceOf, putLines, removeLine, withText } from "./words";

const BLOCKS = ["- flights", "  - in the morning", "- [x] guesthouse", "1. one", "![The bay](assets/bay.png)", "| a | b |\n| --- | --- |\n| 1 | x \\| y |", "```rs\nfn main() {}\n```", "$$\nx^2\n$$", "Words."];
const size = (markdown: string) => markdown.length;

describe("the pieces of a slide's evidence", () => {
  it("are what a person sees in each block", () => {
    expect(BLOCKS.map(pieceOf)).toEqual([
      { kind: "item", depth: 0, marker: "- ", ordered: false, task: null, text: "flights" },
      { kind: "item", depth: 1, marker: "- ", ordered: false, task: null, text: "in the morning" },
      { kind: "item", depth: 0, marker: "- [x] ", ordered: false, task: "done", text: "guesthouse" },
      { kind: "item", depth: 0, marker: "1. ", ordered: true, task: null, text: "one" },
      { kind: "picture", alt: "The bay", src: "assets/bay.png" },
      { kind: "table", rows: [["a", "b"], ["1", "x | y"]] },
      { kind: "code", code: "fn main() {}" },
      { kind: "math", latex: "x^2" },
      { kind: "words", text: "Words." },
    ]);
  });

  it("stay as they were written when their own words are put back", () => {
    for (const block of [...BLOCKS, "\t* odd   spaces ", "3) three"]) {
      const piece = pieceOf(block);
      if ("text" in piece) expect(withText(block, piece.text)).toBe(block);
    }
  });

  it("count on in a numbered list, each level by itself", () => {
    expect(numbersOf(["1. a", "  1. b", "  1. c", "1. d", "- e", "1. f"].map(pieceOf))).toEqual([1, 1, 2, 2, null, 1]);
  });
});

describe("typing in lines", () => {
  it("makes a line of the same kind, a task not yet done, and touches no other block", () => {
    expect(putLines(BLOCKS, 2, ["guest", "house"])).toEqual([...BLOCKS.slice(0, 2), "- [x] guest", "- [ ] house", ...BLOCKS.slice(3)]);
    expect(addLine(BLOCKS, 1).blocks[2]).toBe("  - ");
    expect(addLine([], -1)).toEqual({ blocks: ["- "], caret: { line: 0, at: 0 } });
  });

  it("moves an item deeper with the ones under it, at most one level below the one before", () => {
    expect(indentLine(["- a", "- b", "  - c", "- d"], 1, 1)).toEqual(["- a", "  - b", "    - c", "- d"]);
    expect(indentLine(["- a", "  - b"], 1, 1)).toBeNull();
    expect(indentLine(["- a"], 0, 1)).toBeNull();
    expect(indentLine(["- a", "  - b"], 1, -1)).toEqual(["- a", "- b"]);
    expect(indentLine(["- a"], 0, -1)).toBeNull();
  });

  it("takes a line back into the one before it, and never into a picture", () => {
    expect(joinLine(["- a", "- b"], 1, size)).toEqual({ blocks: ["- ab"], caret: { line: 0, at: 1 } });
    expect(joinLine(["- a", "  - b"], 1, size)?.blocks).toEqual(["- a", "- b"]);
    expect(joinLine(["![p](assets/p.png)", "- b"], 1, size)).toBeNull();
    expect(joinLine(["![p](assets/p.png)", "- "], 1, size)?.blocks).toEqual(["![p](assets/p.png)"]);
    expect(joinLine(["- a"], 0, size)).toBeNull();
  });

  it("takes a block away, and reads pasted lines without their bullets", () => {
    expect(removeLine(BLOCKS, 4).blocks).toHaveLength(BLOCKS.length - 1);
    expect(pastedLines("• one\n\n2. two\r\nthree")).toEqual(["one", "two", "three"]);
  });
});
