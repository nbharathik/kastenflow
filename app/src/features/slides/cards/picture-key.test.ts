import type { Deck } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { pictureKey } from "./picture-key";
import { styleFor } from "./small-raster";

const text = (id: string, run: object) => ({ type: "text", id, x: 0, y: 0, w: 1, h: 1, text: { paragraphs: [{ runs: [run] }] } });
const deck = (over: object = {}) =>
  ({ id: "d", title: "Lamps", size: { w: 960, h: 540 }, theme: { name: "Light", layouts: [] }, present: { slideNumbers: false }, slides: ["a", "b", "c"].map((id) => ({ id, elements: [text(id, { t: id })] })), ...over }) as unknown as Deck;
const key = (of: Deck, index: number, stamps: ReadonlyMap<string, string> | null = new Map()) => pictureKey(of, index, 480, stamps)?.key;
const change = (of: Deck, index: number, over: object) => ({ ...of, slides: of.slides.map((slide, i) => (i === index ? { ...slide, ...over } : { ...slide })) }) as Deck;

describe("the name of a slide's picture", () => {
  it("changes with the slide, its theme and the size, and with nothing that is not drawn", () => {
    const before = deck();
    expect(key(change(before, 1, { elements: [text("b", { t: "other" })] }), 1)).not.toBe(key(before, 1));
    expect(key(change(before, 1, { elements: [text("b", { t: "other" })] }), 0)).toBe(key(before, 0));
    expect(key(change(before, 1, { notes: "said", comments: [{ id: "x" }], transition: { kind: "fade" } }), 1)).toBe(key(before, 1));
    expect(key(deck({ theme: { name: "Dark", layouts: [] } }), 0)).not.toBe(key(before, 0));
    expect(pictureKey(before, 0, 960, null)?.key).not.toBe(key(before, 0));
  });

  it("holds when slides are added in front, unless the slide says its number", () => {
    const front = (of: Deck) => ({ ...of, slides: [{ id: "new", elements: [] }, ...of.slides] }) as unknown as Deck;
    expect(key(front(deck()), 1)).toBe(key(deck(), 0));
    const numbered = change(deck(), 0, { elements: [text("a", { t: "", field: "slideNumber" })] });
    expect(key(front(numbered), 1)).not.toBe(key(numbered, 0));
  });

  it("waits until it is known which files the slide shows, and follows them", () => {
    const shows = change(deck(), 0, { elements: [{ type: "image", id: "i", src: "assets/lamp.png" }] });
    expect(key(shows, 0, null)).toBeUndefined();
    expect(key(shows, 0, new Map([["assets/lamp.png", "one"]]))).not.toBe(key(shows, 0, new Map([["assets/lamp.png", "two"]])));
  });
});

describe("the fonts drawn with", () => {
  it("are those with a letter on the slide", () => {
    const face = (name: string, range: string) => `@font-face { font-family: ${name}; src: url(data:x); unicode-range: ${range}; }`;
    const css = `${face("latin", "U+0000-00FF, U+0131")}${face("greek", "U+0370-03FF")}@font-face { font-family: own; src: url(y); } p { color: red; }`;
    const kept = styleFor(css, "Lamps").join("");
    expect(kept).toContain("latin");
    expect(kept).not.toContain("greek");
    expect(kept).toContain("own");
    expect(kept).toContain("color: red");
    expect(styleFor(css, "λ").join("")).toContain("greek");
  });
});
