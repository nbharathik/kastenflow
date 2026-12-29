// A long note is aligned with what the editor holds by the blocks that did not
// change, so that edits far apart cost no more than the edits themselves.

import { describe, expect, it } from "vitest";

import { alignSequences } from "./align";

const blocks = (n: number) => Array.from({ length: n }, (_, i) => ({ words: `Block ${i}` }));
type Block = { words: string };

/** `eq` by what is in the blocks, and how often it was asked. */
function counted() {
  const seen = { times: 0 };
  const eq = (a: Block, b: Block) => {
    seen.times++;
    return a.words === b.words;
  };
  return { seen, eq };
}

describe("aligning a long note", () => {
  it("costs little when it was changed at both ends", () => {
    const before = blocks(3000);
    const after = [...before];
    after[1] = { words: "New at the start" };
    after.splice(2990, 1, { words: "New at the end" }, { words: "And one more" });
    const { seen, eq } = counted();
    const match = alignSequences(before, after, eq);
    expect(match[1]).toBe(-1);
    expect(match[2990]).toBe(-1);
    expect(match[2]).toBe(2);
    expect(match[2989]).toBe(2989);
    expect(match[2999]).toBe(3000);
    expect(match.filter((at) => at < 0)).toHaveLength(2);
    expect(seen.times).toBeLessThan(10_000);
  });

  it("matches blocks that are alike but not the same object, between those that are", () => {
    const before = blocks(400);
    // Blocks 100 to 103 were made anew with the same words, and one was put in among them.
    const after = [...before];
    after.splice(100, 4, { words: "Block 100" }, { words: "Between" }, { words: "Block 101" }, { words: "Block 102" }, { words: "Block 103" });
    after[1] = { words: "x" };
    after[after.length - 2] = { words: "y" };
    const match = alignSequences(before, after, (a, b) => a.words === b.words);
    expect(match.slice(99, 105)).toEqual([99, 100, 102, 103, 104, 105]);
  });

  it("keeps the order: of blocks that changed places as many as can stay, stay", () => {
    const before = blocks(300);
    // The first ten went to the end.
    const after = [...before.slice(10), ...before.slice(0, 10)];
    const match = alignSequences(before, after, (a, b) => a === b);
    expect(match.slice(0, 10)).toEqual(new Array(10).fill(-1));
    expect(match.slice(10)).toEqual(Array.from({ length: 290 }, (_, i) => i));
  });

  it("does the same with lines, of which many are alike", () => {
    const lines = Array.from({ length: 600 }, (_, i) => (i % 2 ? "" : `Line ${i}`));
    const after = ["First", ...lines.slice(1, 300), "", "Between", "", ...lines.slice(300, 599), "Last"];
    const match = alignSequences(lines, after, (a, b) => a === b);
    const kept = match.flatMap((at, i) => (at < 0 ? [] : [[lines[i], after[at]]]));
    expect(kept.every(([a, b]) => a === b)).toBe(true);
    expect(match.filter((at) => at >= 0)).toEqual([...match.filter((at) => at >= 0)].sort((a, b) => a - b));
    // All but the first and the last line are still there.
    expect(match.filter((at) => at < 0)).toHaveLength(2);
  });
});
