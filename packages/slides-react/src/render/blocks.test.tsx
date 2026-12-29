// @vitest-environment node
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";

import { newDeck } from "../test/engine.ts";
import { drawBlocks } from "./blocks.ts";
import type { SlideMode } from "./context.ts";
import { SlideView } from "./SlideView.tsx";

describe("a block of a page on a slide", () => {
  let draw: (mode: SlideMode) => string;
  beforeAll(async () => {
    const engine = await newDeck("Blocks");
    const slide = engine.deck.slides[0]!.id;
    const box = { x: 40, y: 40, w: 400, h: 200 };
    engine.apply("add_elements", { slide, elements: [{ type: "code", id: "e-one", ...box, language: "Widget", code: "counter: Cups" }, { type: "code", id: "e-two", ...box, language: "python", code: "print(1)" }] });
    draw = (mode) => renderToStaticMarkup(<SlideView deck={engine.deck} slide={engine.deck.slides[0]!} mode={mode} />);
  });

  it("is its code while nobody can draw it", () => {
    expect(draw("present")).toContain('data-el="e-one.1"');
  });

  it("is drawn by the app, to be used in the show alone, and stays its code in a file", () => {
    drawBlocks("widget", ({ source, live, width }) => <p>{`${source} ${live ? "live" : "still"} ${width}`}</p>);
    expect(draw("present")).toContain("counter: Cups live 400");
    expect(draw("thumbnail")).toContain("counter: Cups still 400");
    expect(draw("edit")).toContain("inert");
    expect(draw("export")).toContain('data-el="e-one.1"');
    // Other code is no block.
    expect(draw("present")).toContain('data-el="e-two.1"');
  });
});
