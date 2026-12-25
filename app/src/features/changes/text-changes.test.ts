import { describe, expect, it } from "vitest";

import { markdownFixtures } from "../../test/fixtures";
import { blocksOf } from "./blocks";
import { blocksTouched, joined, made, takenBack, textChanges, textWith, wordsChanged } from "./text-changes";
import { wordDiff } from "./words";

/** The same numbers in each run. */
function dice(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return Math.floor((state / 0x7fffffff) * below) % below;
  };
}

const PIECES = [
  "A paragraph with several plain words in it.",
  "Another one, *with emphasis* and a [[Link]].\nOver two lines.",
  "## A heading",
  "- first item\n- second item\n  - under it\n- third item",
  "1. one step\n2. two steps\n3. three steps",
  "| a | b |\n| - | - |\n| 1 | 2 |\n| 3 | 4 |",
  "> [!note] Mind this\n> The text of a callout.",
  "```ts\nconst a = 1;\n\nconst b = 2;\n```",
  "<!-- columns 50/50 -->\n\nLeft words.\n\n<!-- column -->\n\nRight words.\n\n<!-- /columns -->",
  "<details>\n<summary>More</summary>\n\nHidden words.\n\n</details>",
  "---",
];

const WORDS = ["river", "stone", "quiet", "seven", "lamp", "under", "bright", "paper"];

function page(roll: (n: number) => number, size: number): string[] {
  return Array.from({ length: size }, () => `${PIECES[roll(PIECES.length)]!}`.replace("words", `${WORDS[roll(8)]} ${WORDS[roll(8)]}`));
}

/** Some of a page's blocks with other words, taken out, put in and moved. */
function edited(roll: (n: number) => number, blocks: readonly string[], times: number, mark = "new"): string[] {
  const out = [...blocks];
  for (let k = 0; k < times; k++) {
    const at = roll(out.length + 1);
    const what = roll(4);
    if (what === 0) out.splice(at, 0, `The ${mark} ${WORDS[roll(8)]} ${WORDS[roll(8)]} ${roll(1000)}.`);
    else if (what === 1) out.splice(at, 1);
    else if (what === 2 && out[at]) out[at] = out[at]!.replace(/[a-z]{4,}/, `${mark}${roll(1000)}`);
    else if (out[at]) out.splice(roll(out.length), 0, ...out.splice(at, 1));
  }
  return out;
}

const textOf = (blocks: readonly string[], end = "\n") => blocks.join("\n\n") + (blocks.length > 0 ? end : "");

describe("blocksOf", () => {
  it("covers every page: only white space is between two blocks", () => {
    for (const { name, text } of markdownFixtures()) {
      let at = 0;
      for (const block of blocksOf(text)) {
        expect(text.slice(at, block.start).trim(), name).toBe("");
        expect(text.slice(block.start, block.end)).toBe(block.src);
        at = block.end;
      }
      expect(text.slice(at).trim(), name).toBe("");
    }
  });

  it("takes a list by its items, and a table, columns, a toggle and code whole", () => {
    expect(PIECES.map((piece) => blocksOf(piece).map((b) => b.kind).join())).toEqual(["paragraph", "paragraph", "heading", "item,item,item", "item,item,item", "table", "quote", "code", "columns", "html", "rule"]);
  });
});

describe("textChanges", () => {
  it("says what was added, removed, changed and moved", () => {
    const before = "# Plan\n\nWe start on Monday with the tests.\n\nThe second part stays as it is.\n\nThis one goes away soon.\n\nThe end of it.\n\n- milk\n- bread\n";
    const after = "# Plan\n\nThe second part stays as it was.\n\nThe end of it.\n\nWe start on Monday with the tests.\n\n- milk\n- eggs\n- bread\n";
    const { changes } = textChanges(before, after);
    expect(changes.map((c) => c.kind).sort()).toEqual(["added", "changed", "moved", "removed"]);
    const small = textChanges("One two three four.\n\nLast.\n", "One two five four.\n\nLast.\n");
    expect(small.changes.map((c) => c.kind)).toEqual(["changed"]);
    expect(blocksTouched(small.changes)).toBe(1);
    expect(wordsChanged("One two three four.\n", "One two five six four.\n")).toEqual({ added: 2, removed: 1 });
  });

  it("does not see a change where only an item's number is another", () => {
    const { changes } = textChanges("1. one\n2. two\n3. three\n", "1. zero\n2. one\n3. two\n4. three\n");
    expect(changes.map((c) => c.kind)).toEqual(["added"]);
  });

  it("takes one change back and leaves every other byte", () => {
    const roll = dice(7);
    for (let run = 0; run < 400; run++) {
      const blocks = page(roll, 2 + roll(8));
      const eol = run % 5 === 0 ? "\r\n" : "\n";
      const write = (list: readonly string[]) => textOf(list, run % 3 === 0 ? "" : "\n").replace(/\n/g, eol);
      const [before, after] = [write(blocks), write(edited(roll, blocks, 1 + roll(5)))];
      const all = textChanges(before, after);
      expect(textWith(all, () => true)).toBe(after);
      expect(textWith(all, () => false)).toBe(all.changes.length > 0 ? before : after);
      for (const change of all.changes) {
        const back = takenBack(all, change);
        const first = change.parts.reduce((least, part) => Math.min(least, part.after.from), after.length);
        const last = change.parts.reduce((most, part) => Math.max(most, part.after.to), 0);
        expect(back.startsWith(after.slice(0, first).trimEnd()), "what stands before it").toBe(true);
        expect(back.trimEnd().endsWith(after.slice(last).trim()), "what stands after it").toBe(true);
        const forward = made(all, change);
        if (all.changes.length > 1) expect(forward).not.toBe(before);
      }
    }
  });

  it("gives the old blocks back when the changes are taken back one after the other", () => {
    const roll = dice(11);
    for (let run = 0; run < 300; run++) {
      const blocks = page(roll, 2 + roll(8));
      const before = textOf(blocks);
      let now = textOf(edited(roll, blocks, 1 + roll(5)));
      for (let step = 0; step < 60; step++) {
        const all = textChanges(before, now);
        if (all.changes.length === 0) break;
        now = takenBack(all, all.changes[roll(all.changes.length)]!);
      }
      expect(blocksOf(now).map((b) => b.key)).toEqual(blocksOf(before).map((b) => b.key));
    }
  });

  it("gives the new blocks when the changes are made one after the other", () => {
    const roll = dice(13);
    for (let run = 0; run < 300; run++) {
      const blocks = page(roll, 2 + roll(8));
      let now = textOf(blocks);
      const after = textOf(edited(roll, blocks, 1 + roll(5)));
      for (let step = 0; step < 60; step++) {
        const all = textChanges(now, after);
        if (all.changes.length === 0) break;
        now = made(all, all.changes[roll(all.changes.length)]!);
      }
      expect(blocksOf(now).map((b) => b.key)).toEqual(blocksOf(after).map((b) => b.key));
    }
  });

  it("keeps exact bytes round a change at the start, in the middle and at the end", () => {
    const at = (before: string, after: string, n = 0) => {
      const all = textChanges(before, after);
      return takenBack(all, all.changes[n]!);
    };
    expect(at("A\n", "A\n\nB\n")).toBe("A\n");
    expect(at("A", "New\n\nA")).toBe("A");
    expect(at("# H\nText\n", "# H\n\nNew one\n\nText\n")).toBe("# H\nText\n");
    expect(at("One.\n\nTwo\tthree.  \nfour\n\n\n\nFive.\n", "One.\n\nSix three.  \nfour\n\n\n\nFive changed.\n", 1)).toBe("One.\n\nSix three.  \nfour\n\n\n\nFive.\n");
  });

  it("compares a page of 5,000 blocks in a moment", () => {
    const roll = dice(3);
    const blocks = Array.from({ length: 5000 }, (_, i) => `Paragraph ${i} about ${WORDS[roll(8)]} and ${WORDS[roll(8)]}, with some more to read.`);
    const [before, after] = [textOf(blocks), textOf(edited(roll, blocks, 200))];
    textChanges(before, after);
    const start = performance.now();
    expect(textChanges(before, after).changes.length).toBeGreaterThan(50);
    // The aim is 200 ms; the rest is room for a busy computer.
    expect(performance.now() - start).toBeLessThan(600);
  });
});

describe("joined", () => {
  it("keeps all that I wrote and takes in what was changed elsewhere", () => {
    const base = "First.\n\nSecond thought here.\n\nThird.\n";
    const both = joined(base, "First.\n\nSecond thought here, and mine.\n\nThird.\n", "First of all.\n\nSecond thought here.\n\nThird.\n\nFourth.\n");
    expect(both).toEqual({ text: "First of all.\n\nSecond thought here, and mine.\n\nThird.\n\nFourth.\n", apart: 0, theirs: expect.any(String) });
  });

  it("leaves the block that I changed too, and says what they made of it", () => {
    const base = "First.\n\nSecond thought here.\n\nThird.\n";
    const both = joined(base, "First.\n\nSecond thought here, and mine.\n\nThird.\n", "First.\n\nSecond idea here.\n\nThird!\n");
    expect(both.text).toBe("First.\n\nSecond thought here, and mine.\n\nThird!\n");
    expect(both.apart).toBe(1);
    expect(both.theirs).toBe("First.\n\nSecond idea here.\n\nThird!\n");
  });

  it("puts both in when both wrote at the end", () => {
    expect(joined("First.\n", "First.\n\nMine\n", "First.\n\nTheirs\n").text).toBe("First.\n\nMine\n\nTheirs\n");
  });

  it("never loses a word of mine, whatever comes in", () => {
    const roll = dice(17);
    for (let run = 0; run < 600; run++) {
      const blocks = page(roll, 1 + roll(8));
      const base = textOf(blocks);
      const mine = textOf(edited(roll, blocks, 1 + roll(4), "mine"));
      const theirs = textOf(edited(roll, blocks, 1 + roll(4), "theirs"));
      const both = joined(base, mine, theirs);
      const count = (text: string) => (text.match(/mine\d*/g) ?? []).sort().join();
      expect(count(both.text)).toBe(count(mine));
      // Every one of their new words is in the page, or in what waits.
      for (const word of theirs.match(/theirs\d+|new theirs \w+ \w+ \d+/g) ?? []) expect(both.text.includes(word) || both.theirs.includes(word)).toBe(true);
    }
  });
});

describe("wordDiff", () => {
  it("marks words, and gives both texts back", () => {
    expect(wordDiff("We meet on Monday, early.", "We meet on Friday, very early.").map((r) => `${r.kind}:${r.text}`)).toEqual(["same:We meet on ", "removed:Monday,", "added:Friday, very", "same: early."]);
    const roll = dice(5);
    for (let run = 0; run < 200; run++) {
      const line = () => Array.from({ length: roll(12) }, () => WORDS[roll(8)]).join(" ");
      const [before, after] = [line(), line()];
      const runs = wordDiff(before, after);
      expect(runs.filter((r) => r.kind !== "added").map((r) => r.text).join("")).toBe(before);
      expect(runs.filter((r) => r.kind !== "removed").map((r) => r.text).join("")).toBe(after);
      for (const r of runs) expect((r.kind === "added" ? after.slice(r.after) : before.slice(r.before)).startsWith(r.text)).toBe(true);
    }
  });
});
