import { describe, expect, it } from "vitest";

import { piecesOf } from "./handout.tsx";
import { languageOf } from "./language.ts";

describe("notes on a handout", () => {
  const lines = (n: number): string => Array.from({ length: n }, (_, i) => `line ${i + 1}`).join("\n");

  it("go on over the next pages, and no word is lost", () => {
    const notes = `${lines(12)}\n${"a longer sentence of the talk ".repeat(40)}`;
    const pieces = piecesOf(notes, 5, 10);
    expect(pieces.length).toBeGreaterThan(2);
    expect(pieces[0]?.split("\n")).toHaveLength(5);
    expect(pieces.join(" ").split(/\s+/).filter(Boolean)).toEqual(notes.split(/\s+/).filter(Boolean));
  });

  it("are one empty piece for a slide without any", () => {
    expect(piecesOf("", 5, 10)).toEqual([""]);
  });
});

describe("the language of a text", () => {
  it("is found by its small words, and not guessed from a few names", () => {
    expect(languageOf("The results of the model are in the table and we compare it with the baseline")).toBe("en");
    expect(languageOf("Die Ergebnisse sind in der Tabelle und wir vergleichen sie mit dem Modell")).toBe("de");
    expect(languageOf("GPT Llama BLEU 27.3")).toBeNull();
  });
});
