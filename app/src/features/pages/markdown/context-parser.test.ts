// A note with link or footnote definitions reads a block with them beside it
// only when the block can use them (it has a `[`), and reads the definitions
// themselves only then.

import { describe, expect, it } from "vitest";

import { contextualParser, type MarkdownCodec } from "./codec";

function counting() {
  const calls: string[] = [];
  const codec: MarkdownCodec<string> = {
    blockRanges: () => [],
    parse(markdown) {
      calls.push(markdown);
      return markdown.split("\n\n").filter(Boolean);
    },
    serialize: (nodes) => nodes.join("\n\n"),
    eq: (a, b) => a === b,
    typeOf: () => "p",
  };
  return { codec, calls };
}

describe("reading a block with the note's definitions", () => {
  it("reads nothing until a block is asked for, and a block without a bracket once", () => {
    const { codec, calls } = counting();
    const parse = contextualParser(codec, "[ref]: https://example.com");
    expect(calls).toEqual([]);
    expect(parse("Plain words, no reference.")).toEqual(["Plain words, no reference."]);
    expect(calls).toEqual(["Plain words, no reference."]);
  });

  it("reads a block with a bracket together with the definitions", () => {
    const { codec, calls } = counting();
    const parse = contextualParser(codec, "[ref]: https://example.com");
    expect(parse("See [the ref][ref].")).toEqual(["See [the ref][ref]."]);
    // The block alone, the definitions once (to count them), the block with them.
    expect(calls).toEqual(["See [the ref][ref].", "[ref]: https://example.com", "See [the ref][ref].\n\n[ref]: https://example.com"]);
    parse("Again [ref].");
    // The definitions are not counted again.
    expect(calls.filter((c) => c === "[ref]: https://example.com")).toHaveLength(1);
  });
});
