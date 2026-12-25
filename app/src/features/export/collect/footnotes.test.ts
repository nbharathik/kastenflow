import { readPage, type Resolver } from "@kastenflow/web-viewer/render";
import { describe, expect, it } from "vitest";

import { counted, marksIn, namedApart, withNotes } from "./footnotes";

const resolver: Resolver = { wiki: (title) => ({ to: "nowhere", title }), link: (title) => ({ to: "nowhere", title }), picture: () => ({ from: "nowhere" }), cite: () => null };
const read = (text: string) => readPage(text, resolver);

describe("the footnotes of a page shown in another", () => {
  it("are counted through both pages as they are read, each mark with its own note", () => {
    const outer = read("One[^1] and two[^2].\n\n[^1]: Outer one.\n[^2]: Outer two.\n");
    const inner = read("- In a list[^1], again[^1]\n\n[^1]: Inner one.\n");
    const theirs = namedApart(inner, "p1");
    const blocks = [...inner.blocks, ...outer.blocks];
    const notes = counted(blocks, [...outer.footnotes, ...theirs]);
    expect(marksIn(blocks).map((m) => m.n)).toEqual([1, 1, 2, 3]);
    expect(notes.map((note) => [note.n, JSON.stringify(note.children).includes("Inner")])).toEqual([[1, true], [2, false], [3, false]]);
  });

  it("come along with one section, only those it names", () => {
    const body = "## A\n\nText[^a].\n\n## B\n\nMore[^b].\n\n[^a]: Of A\n    and on.\n\n[^b]: Of B.\n";
    expect(withNotes("## A\n\nText[^a].\n", body)).toBe("## A\n\nText[^a].\n\n[^a]: Of A\n    and on.\n");
    expect(withNotes("plain", body)).toBe("plain");
  });
});
