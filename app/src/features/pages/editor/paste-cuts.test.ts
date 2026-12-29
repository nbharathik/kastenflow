// A long text is cut where the blocks are, so that the parts read as the whole.

import { describe, expect, it } from "vitest";

import { cutsOf, definitionsOf, named, type CutKind } from "./paste-cuts";

/** The lines a cut of this kind falls before. */
const before = (text: string, kind: CutKind) => cutsOf(text).filter((cut) => cut.kind === kind).map((cut) => text.slice(cut.at).split("\n")[0]);

describe("where a long text is cut", () => {
  it("is before every block that stands alone", () => {
    expect(before("# One\n\nWords\nthat go on.\n\n> Quote\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\nEnd", "block")).toEqual(["# One", "Words", "> Quote", "| a | b |", "End"]);
  });

  it("is not in code, a formula, a comment, a toggle, columns or a view of pages, however many empty lines they have", () => {
    const text = [
      "```js\na\n\nb\n```",
      "~~~\n```\n\nc\n~~~",
      "$$\nx\n\ny\n$$",
      "<!-- a note\n\nto self -->",
      "<details><summary>T</summary>\n\nInside\n\n</details>",
      "<!-- columns 40/60 -->\n\nLeft\n\n<!-- column -->\n\nRight\n\n<!-- /columns -->",
      '<!-- view table {"name":"Now"} -->\n\n- [[One]]\n\n- [[Two]]\n\n<!-- /view -->',
      "End",
    ].join("\n\n");
    expect(before(text, "block")).toEqual(["```js", "~~~", "$$", "<!-- a note", "<details><summary>T</summary>", "<!-- columns 40/60 -->", '<!-- view table {"name":"Now"} -->', "End"]);
    expect(before(text, "line")).toEqual([]);
  });

  it("goes on after a toggle that is never closed", () => {
    expect(before("<details><summary>T</summary>\n\nOne\n\nTwo", "block")).toEqual(["<details><summary>T</summary>", "One", "Two"]);
  });

  it("is before the items of a list, not inside one", () => {
    const text = "- One\n  more\n- Two\n\n  still two\n\n- Three\nand lazily on\n* Another list\n\nEnd";
    expect(before(text, "item")).toEqual(["- Two", "- Three"]);
    expect(before(text, "block")).toEqual(["- One", "End"]);
    expect(before("1. One\n2. Two\n3) Other", "item")).toEqual(["2. Two"]);
  });

  it("is before a line of a log, not in a table, a quote or before what makes a heading of a line", () => {
    expect(before("one\ntwo\nthree", "line")).toEqual(["two", "three"]);
    expect(before("a | b\n- | -\n1 | 2\n3 | 4", "line")).toEqual([]);
    expect(before("> one\n> two", "line")).toEqual([]);
    expect(before("Title\n=====\n\n<div>\ntext\n</div>", "line")).toEqual([]);
  });

  it("is quick in a long text", () => {
    const text = "A line of a log without anything between\n".repeat(50_000);
    const began = performance.now();
    expect(cutsOf(text)).toHaveLength(50_000);
    expect(performance.now() - began).toBeLessThan(2000);
  });
});

describe("the definitions of a long text", () => {
  it("are handed to the parts that name them", () => {
    const all = definitionsOf("[Guide]: https://example.com/a\n[other]: https://example.com/b\n\nWords.[^1]\n\n[^1]: A note.\n");
    expect(named("See [the guide][guide].", all)).toBe("[Guide]: https://example.com/a");
    expect(named("Words.[^1]", all)).toBe("[^1]: A note.");
    expect(named("Nothing [here](x).", all)).toBe("");
  });
});
