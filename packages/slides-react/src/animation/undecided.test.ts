import type { Element, Slide } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { REPLACES_KEY, clicksWithout, decidedDeck, replacementsOn, undecided } from "./undecided.ts";

const box = { x: 0, y: 0, w: 100, h: 100 };
const text = (id: string, extra: object = {}): Element => ({ type: "text", id, ...box, text: { paragraphs: [{ runs: [{ t: id }] }] }, ...extra }) as Element;
const moving = (id: string, replaces: unknown, extra: object = {}): Element => ({ type: "image", id, ...box, src: `assets/${id}.animation.svg`, [REPLACES_KEY]: replaces, ...extra }) as unknown as Element;
const group = (id: string, children: Element[]): Element => ({ type: "group", id, ...box, children }) as Element;
const slide = (elements: Element[], extra: Partial<Slide> = {}): Slide => ({ id: "s", layout: "blank", elements, ...extra });
const ids = (s: Slide): string[] => s.elements.map((e) => e.id);

describe("an animation that waits beside its original", () => {
  it("never stands on the slide together with it, and the original is what is shown", () => {
    const s = slide([text("a"), text("b"), text("other"), moving("m", ["a", "b"])]);
    expect(ids(undecided(s))).toEqual(["a", "b", "other"]);
    expect(ids(undecided(s, () => "animation"))).toEqual(["other", "m"]);
  });

  it("is an ordinary animation once the originals are gone, or when the field says nothing", () => {
    for (const replaces of [["gone"], [], "a", [7], ["m"]]) {
      const s = slide([text("a"), moving("m", replaces)]);
      expect(replacementsOn(s)).toEqual([]);
      expect(undecided(s)).toBe(s);
    }
  });

  it("never hides the group it stands in, and finds originals in groups", () => {
    const inside = slide([group("g", [text("a"), moving("m", ["g", "a"])])]);
    expect(replacementsOn(inside)[0]?.originals).toEqual(["a"]);
    const whole = slide([group("g", [text("a"), text("b")]), moving("m", ["g", "a"])]);
    expect(replacementsOn(whole)[0]?.originals).toEqual(["g"]);
    expect(ids(undecided(whole, () => "animation"))).toEqual(["m"]);
    const alone = slide([group("g", [text("a")]), moving("m", ["a"])]);
    expect(ids(undecided(alone, () => "animation"))).toEqual(["m"]);
  });

  it("shows one of several animations of the same thing", () => {
    const s = slide([text("a"), moving("m", ["a"]), moving("n", ["a"])]);
    expect(ids(undecided(s))).toEqual(["a"]);
    expect(ids(undecided(s, () => "animation"))).toEqual(["n"]);
  });

  it("takes the clicks only the hidden one needs with it, and leaves clicks somebody added", () => {
    const m = moving("m", ["a"], { animation: { steps: [0, 1, 2, 3] } });
    const a = text("a", { stepStates: { 0: "hidden", 1: "normal" } });
    expect(undecided(slide([a, m], { steps: 3 })).steps).toBe(1);
    expect(undecided(slide([a, m], { steps: 5 })).steps).toBe(5);
    expect(clicksWithout(slide([a, m], { steps: 3 }), new Set(["a"]))).toBe(3);
  });

  it("gives a deck in which nothing waits back as it is", () => {
    const deck = { ...plainDeck([]).deck, slides: [slide([text("a")])] };
    expect(decidedDeck(deck)).toBe(deck);
    expect(decidedDeck({ ...deck, slides: [slide([text("a"), moving("m", ["a"])])] }).slides[0]?.elements).toHaveLength(1);
  });
});
