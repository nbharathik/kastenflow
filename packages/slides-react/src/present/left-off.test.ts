import type { Deck } from "@kasten-slides/wasm";
import { beforeEach, describe, expect, it } from "vitest";

import { GOES_ON_MS, forgetPlace, keepPlace, placeLeft } from "./left-off.ts";

const deck = (id: string, slides: { id: string; hidden?: boolean }[]): Deck => ({ id, slides }) as unknown as Deck;
const talk = deck("d1", [{ id: "a" }, { id: "b" }, { id: "c", hidden: true }]);
const place = { slide: "b", step: 2, since: 1000 };

describe("a talk that was cut off", () => {
  beforeEach(() => localStorage.clear());

  it("goes on at its slide and step, with the clock it had", () => {
    keepPlace("d1", place, 5000);
    expect(placeLeft(talk, 6000)).toEqual(place);
  });

  it("is over when it was ended, or when it was long ago", () => {
    keepPlace("d1", place, 5000);
    expect(placeLeft(talk, 5001 + GOES_ON_MS)).toBeNull();
    forgetPlace();
    expect(placeLeft(talk, 6000)).toBeNull();
  });

  it("is of its own deck, and of a slide that is still shown", () => {
    keepPlace("d1", place, 5000);
    expect(placeLeft(deck("d2", [{ id: "b" }]), 6000)).toBeNull();
    keepPlace("d1", { ...place, slide: "c" }, 5000);
    expect(placeLeft(talk, 6000)).toBeNull();
    keepPlace("d1", { ...place, slide: "gone" }, 5000);
    expect(placeLeft(talk, 6000)).toBeNull();
  });

  it("is nothing when what was kept cannot be read", () => {
    localStorage.setItem("kasten-slides-show-place", "{");
    expect(placeLeft(talk, 6000)).toBeNull();
  });
});
