import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { slideWords } from "./deck";

const read = (name: string) => slideWords(readFileSync(new URL(`../../../../fixtures/${name}`, import.meta.url), "utf8"));

describe("what a deck's slides say", () => {
  it("gives each slide's title, words and notes in order", () => {
    const slides = read("vault-1.2.5/projects/ridge-walk/decks/the-walk.deck")!;
    expect(slides[0]).toEqual({ title: "The walk", words: [], notes: "", hidden: false });
    expect(slides[1]).toMatchObject({ title: "What we saw", notes: "Speak slowly." });
    expect(slides[1]!.words[0]).toBe("Heron");
  });

  it("finds the words inside groups and tables, and takes damaged files for what they are", () => {
    const text = (t: string) => ({ paragraphs: [{ runs: [{ t }] }] });
    const deck = { slides: [{ hidden: true, elements: [{ type: "table", rows: [[{ text: text("cell") }]] }, { type: "group", elements: [{ type: "text", text: text("inside") }] }] }, "no slide", {}] };
    expect(slideWords(JSON.stringify(deck))).toEqual([
      { title: "", words: ["cell", "inside"], notes: "", hidden: true },
      { title: "", words: [], notes: "", hidden: false },
    ]);
    expect(slideWords("{")).toBeNull();
    expect(slideWords("[]")).toBeNull();
  });
});
