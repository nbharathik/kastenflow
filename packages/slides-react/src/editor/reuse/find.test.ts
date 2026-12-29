// Finding slides of every deck by their words: what counts as words, the order, and which decks have a slide already.

import type { Deck, Slide } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { type DeckOfSlides, findSlides, indexSlide, usedIn, usesOf } from "./find.ts";
import { rowsOf, step } from "./rows.ts";

const text = (id: string, words: string[], placeholder?: string) => ({ type: "text", id, ...(placeholder ? { placeholder } : {}), text: { paragraphs: [{ runs: words.map((t) => ({ t })) }] } });
const slide = (id: string, elements: unknown[], more: object = {}): Slide => ({ id, layout: "blank", elements, ...more }) as Slide;

function deckOf(title: string, modified: number, slides: Slide[], archive: Slide[] = []): DeckOfSlides {
  const made = { info: { id: `${title}.deck`, title, slides: slides.length, modified }, deck: { id: `d-${title}`, slides } as unknown as Deck, slides: [] } as DeckOfSlides;
  made.slides = [...slides.map((one, i) => indexSlide(made, one, i + 1)), ...archive.map((one, i) => indexSlide(made, one, i + 1, true))];
  return made;
}

const old = deckOf("Budget", 1, [
  slide("s-1", [text("a", ["Reve", "nue in Zürich"], "title")]),
  slide("s-2", [{ type: "chart", id: "c", kind: "bar", categories: ["North"], series: [{ name: "Revenue", values: [1] }], style: { fill: { color: "accent1" } } }]),
]);
const recent = deckOf(
  "Plan",
  2,
  [
    slide("s-3", [{ type: "table", id: "t", columns: [1], rows: [{ cells: [text("x", ["Revenue"])] }] }], { notes: "Say hello to Ada" }),
    slide("s-4", [text("b", ["Next steps"], "title")], { origin: { deckId: "d-Budget", slide: "s-1" } }),
  ],
  [slide("s-5", [text("d", ["Old revenue"], "title")])],
);
const ids = (query: string): string[] => findSlides([old, recent], query).map((found) => found.slide.id);

describe("finding slides", () => {
  it("reads titles, tables, charts and notes, titles first and the deck changed last before the others", () => {
    expect(ids("revenue")).toEqual(["s-5", "s-1", "s-3", "s-2"]);
    expect(ids("ada")).toEqual(["s-3"]);
  });

  it("wants every word, in any order, without minding accents, capitals or a word set in two looks", () => {
    expect(ids("ZURICH revenue")).toEqual(["s-1"]);
    expect(ids("north budget")).toEqual(["s-2"]);
    expect(ids("revenue ada zurich")).toEqual([]);
  });

  it("does not take the looks of a slide for its words", () => {
    expect(ids("accent1")).toEqual([]);
  });

  it("gives the slides of every deck for no words, without the ones put aside", () => {
    expect(ids(" ")).toEqual(["s-3", "s-4", "s-1", "s-2"]);
  });

  it("says which decks have a slide already", () => {
    const uses = usesOf([old, recent].map(({ info, deck }) => ({ title: info.title, deck })));
    expect(usedIn(uses, old.slides[0]!)).toEqual(["Plan"]);
    expect(usedIn(uses, old.slides[1]!)).toEqual([]);
  });
});

describe("the rows of the results", () => {
  const found = [...recent.slides, ...old.slides];

  it("begin again with each deck when they are grouped, and the arrows step over the names", () => {
    const rows = rowsOf(found, true);
    expect(rows.map((row) => ("head" in row ? row.head : row.slides.length))).toEqual(["Plan", 2, 1, "Budget", 2]);
    expect(step(rows, 1, "ArrowDown")).toBe(2);
    expect(step(rows, 2, "ArrowDown")).toBe(3);
    expect(step(rows, 4, "ArrowRight")).toBe(4);
    expect(step(rows, 0, "ArrowUp")).toBe(0);
  });
});
