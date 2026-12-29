// Slides of another deck put into this one, in both looks: what a person wrote comes along, one undo takes it back, and in the old look
// nothing on the slide is left to this deck's theme.

import { DeckEngine, type Deck, type Element, type Slide, type Text } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { newDeck } from "../../test/engine.ts";
import { boxOf } from "../../theme/index.ts";
import { openDeck } from "../filmstrip/test-support.ts";
import { type DeckOfSlides, type FoundSlide, indexSlide, slideWords } from "./find.ts";
import { forgetDecks, readDecks } from "./read-decks.ts";
import { layoutFor, takeSlides } from "./take.ts";

/** A dark deck of another page size with a slide that has a title, points, a table, a picture, a chart, cards, notes, steps and a comment. */
async function other(change: (deck: Deck) => void = () => {}, theme = "Classic Dark"): Promise<FoundSlide[]> {
  const engine = await newDeck("Results", theme);
  engine.apply("add_slide", { layout: "title-body", content: { title: "Revenue grew", body: "- Point one\n- Point two" } });
  const slide = engine.deck.slides[1]!.id;
  const box = { x: 100, y: 300, w: 200, h: 120 };
  const cell = (t: string) => ({ text: { paragraphs: [{ runs: [{ t }] }] } });
  engine.apply("add_elements", {
    slide,
    elements: [
      { type: "table", id: "table", ...box, columns: [100, 100], headerRow: true, tableStyle: { preset: "accent", bandedRows: true }, rows: [{ cells: [cell("Year"), cell("Sum")] }, { cells: [cell("2025"), cell("12")] }] },
      { type: "image", id: "picture", ...box, src: "assets/plot.png", alt: "The plot" },
      { type: "chart", id: "chart", ...box, kind: "bar", categories: ["North", "South"], series: [{ name: "Sales", values: [3, 4] }] },
      { type: "card-grid", id: "cards", ...box, cards: [{ title: "First card", body: "What it says" }] },
      { type: "text", id: "late", ...box, text: { paragraphs: [{ runs: [{ t: "Later" }] }] }, stepStates: { 0: "hidden", 1: "normal" } },
    ] as Element[],
  });
  engine.apply("set_slide_steps", { slide, steps: 1 });
  engine.apply("set_notes", { slide, notes: "Say this first" });
  engine.apply("set_transition", { ids: [slide], transition: { kind: "fade" } });
  engine.apply("add_deck_comment", { slide, text: "Is this right?" });
  engine.apply("set_page_size", { preset: "4:3" });
  const deck = JSON.parse(engine.save()) as Deck;
  change(deck);
  const made: DeckOfSlides = { info: { id: "talks/results.deck", title: "Results", slides: 2 }, deck: DeckEngine.open(JSON.stringify(deck)).deck, slides: [] };
  made.slides = made.deck.slides.map((one, i) => indexSlide(made, one, i + 1));
  return made.slides;
}

const SAID = ["Revenue grew", "Point one", "Point two", "Year", "Sum", "2025", "12", "The plot", "North", "Sales", "First card", "What it says", "Later", "Say this first"];

function expectWhole(slide: Slide, from: FoundSlide): void {
  const words = slideWords(slide);
  for (const said of SAID) expect(words).toContain(said);
  expect(slide.notes).toBe("Say this first");
  expect(slide.steps).toBe(1);
  expect(slide.transition).toMatchObject({ kind: "fade" });
  expect(slide.comments ?? []).toEqual([]);
  expect(slide.elements.find((element) => element.id === "late")?.stepStates).toEqual({ 0: "hidden", 1: "normal" });
  expect(slide.elements.find((element) => element.id === "picture")).toMatchObject({ src: "assets/plot.png" });
  expect(slide.origin).toEqual({ deck: "talks/results.deck", deckId: from.deck.deck.id, slide: from.slide.id, title: "Results" });
}

describe.each(["here", "was"] as const)("taking a slide, look %s", (look) => {
  it("keeps all it says, goes after the current slide and is one undo", async () => {
    const { session, errors } = await openDeck({ slides: 3 });
    const [, found] = await other();
    const before = session.core.save();
    session.goTo(session.deck.slides[1]!.id);
    const [id] = takeSlides(session, [found!], look);
    expect(errors).toEqual([]);
    expect(session.deck.slides[2]!.id).toBe(id);
    expect(session.state.slideId).toBe(id);
    expectWhole(session.slide!, found!);
    session.undo();
    expect(session.core.save()).toBe(before);
  });

  it("takes several, from two decks and one of them twice, as one undo", async () => {
    const { session, errors } = await openDeck({ slides: 2 });
    const [one, two] = [await other(), await other((deck) => void (deck.id = "d-second"))];
    const before = session.core.save();
    const first = takeSlides(session, [one[1]!, two[1]!, one[0]!], look);
    expect(errors).toEqual([]);
    expect(first).toHaveLength(3);
    expect(session.deck.slides.slice(1, 4).map((slide) => slide.id)).toEqual([...first]);
    const again = takeSlides(session, [one[1]!], look);
    expect(again).toHaveLength(1);
    expect(first).not.toContain(again[0]);
    session.undo();
    session.undo();
    expect(session.core.save()).toBe(before);
  });
});

describe("this deck's look", () => {
  it("prefers a layout here with the same slots when the slide's own is not here", async () => {
    const { session } = await openDeck({ slides: 1 });
    const [, found] = await other((deck) => {
      Object.assign(deck.theme.layouts.find((layout) => layout.name === "title-body")!, { name: "house-points", label: "House points" });
      deck.slides[1]!.layout = "house-points";
    });
    expect(layoutFor(session.deck, found!.deck.deck, found!.slide)).toBe("title-body");
    takeSlides(session, [found!], "here");
    expect(session.slide!.elements.map((element) => element.placeholder).filter(Boolean)).toEqual(["title", "body"]);
  });

  it("keeps what stood in a slot no layout here has, where it was", async () => {
    const { session } = await openDeck({ slides: 1 });
    const [, found] = await other((deck) => {
      const layout = deck.theme.layouts.find((one) => one.name === "title-body")!;
      layout.name = "house";
      layout.placeholders.find((slot) => slot.role === "body")!.role = "aside";
      deck.slides[1]!.layout = "house";
      deck.slides[1]!.elements.find((element) => element.placeholder === "body")!.placeholder = "aside";
    });
    takeSlides(session, [found!], "here");
    const body = session.slide!.elements.find((element) => element.type === "text" && element.text.paragraphs.length === 2)!;
    expect(body.placeholder ?? null).toBeNull();
    expect(body.w).toBeGreaterThan(0);
    expect(slideWords(session.slide!)).toContain("Point two");
  });
});

describe("as it was", () => {
  it("leaves no colour, font, size or box to this deck, and draws nothing of this deck behind it", async () => {
    const { session } = await openDeck({ slides: 1 });
    const [, found] = await other();
    const { theme } = found!.deck.deck;
    takeSlides(session, [found!], "was");
    const slide = session.slide!;
    expect(JSON.stringify(slide)).not.toMatch(/"(color|bulletColor|highlight)":"(text|bg|accent)\d"/);
    expect(slide.background?.color?.toLowerCase()).toBe(theme.colors.bg1.toLowerCase());
    expect(session.deck.theme.layouts.find((layout) => layout.name === slide.layout)).toMatchObject({ hideMaster: true, placeholders: [] });
    const title = slide.elements.find((element) => element.placeholder === "title") as Element & { text: Text };
    const run = title.text.paragraphs[0]!.runs[0]!;
    expect(run.font).toBe(theme.fonts.heading.family);
    expect(run.color?.toLowerCase()).toBe(theme.colors[theme.textStyles.title!.color as "text1"].toLowerCase());
    const was = found!.slide.elements.find((element) => element.placeholder === "title")!;
    const scale = session.deck.size.w / found!.deck.deck.size.w;
    expect(title.w).toBeCloseTo(boxOf(theme, found!.slide.layout, was)!.w * scale, 0);
    // Only one layout is added, however many slides come.
    const layouts = session.deck.theme.layouts.length;
    takeSlides(session, [found!], "was");
    expect(session.deck.theme.layouts).toHaveLength(layouts);
  });
});

describe("a chart as it was", () => {
  const chartOf = (slide: Slide) => slide.elements.find((element) => element.id === "chart")!;

  it("stays a chart between two light decks", async () => {
    const { session } = await openDeck({ slides: 1 });
    const [, found] = await other(undefined, "Classic");
    takeSlides(session, [found!], "was");
    expect(chartOf(session.slide!)).toMatchObject({ type: "chart", series: [{ name: "Sales", values: [3, 4], color: found!.deck.deck.theme.colors.accent1 }] });
  });

  it("is shapes with colours of their own from a dark deck to a light one, and still says its numbers", async () => {
    const { session } = await openDeck({ slides: 1 });
    const [, found] = await other();
    takeSlides(session, [found!], "was");
    const chart = chartOf(session.slide!);
    expect(chart.type).toBe("group");
    expect(chart.alt).toBe("Chart. Sales: North 3, South 4");
  });
});

describe("reading the other decks", () => {
  it("leaves out the open deck and one that is broken, and reads a deck again only when it changed", async () => {
    forgetDecks();
    const text = JSON.stringify((await other())[0]!.deck.deck);
    const reads: string[] = [];
    let modified = 1;
    const host = {
      deckPath: "open.deck",
      decks: {
        list: async () => ["open.deck", "good.deck", "broken.deck"].map((id) => ({ id, title: id, slides: 2, modified })),
        read: async (id: string) => {
          reads.push(id);
          return id === "good.deck" ? text : "{";
        },
      },
    };
    const shown: string[] = [];
    const read = () => readDecks(host, (deck) => shown.push(`${deck.info.id} ${deck.slides.length}`));
    await read();
    await read();
    expect(shown).toEqual(["good.deck 2", "good.deck 2"]);
    expect(reads.filter((id) => id === "good.deck")).toHaveLength(1);
    modified = 2;
    await read();
    expect(reads.filter((id) => id === "good.deck")).toHaveLength(2);
    expect(reads).not.toContain("open.deck");
  });
});
