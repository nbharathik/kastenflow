import { describe, expect, it } from "vitest";

import { ABOVE_BLOCK, BESIDE, placeBar } from "./place.ts";

const size = { w: 200, h: 36 };
const area = { x: -24, y: -24, w: 848, h: 498 };

describe("where the small bar goes", () => {
  it("is above the thing, in its middle, clear of the handle that turns it", () => {
    expect(placeBar({ thing: { x: 300, y: 200, w: 100, h: 50 }, size, area, words: [] })).toEqual({ x: 250, y: 200 - ABOVE_BLOCK - 36 });
  });

  it("goes below when there is no room above, and stays in what can be seen", () => {
    expect(placeBar({ thing: { x: 0, y: 10, w: 60, h: 50 }, size, area, words: [] })).toEqual({ x: -20, y: 60 + BESIDE });
  });

  it("goes below when words stand above", () => {
    const at = placeBar({ thing: { x: 300, y: 200, w: 100, h: 50 }, size, area, words: [{ x: 0, y: 100, w: 800, h: 80 }] });
    expect(at?.y).toBe(250 + BESIDE);
  });

  it("covers the least of the words when it has to cover some", () => {
    const words = [
      { x: 0, y: 100, w: 800, h: 80 },
      { x: 0, y: 290, w: 800, h: 80 },
      { x: 100, y: 180, w: 700, h: 100 },
    ];
    expect(placeBar({ thing: { x: 300, y: 200, w: 100, h: 50 }, size, area, words })?.y).toBe(250 + BESIDE);
  });

  it("goes beside a tall thing", () => {
    const at = placeBar({ thing: { x: 100, y: -10, w: 200, h: 470 }, size, area, words: [] });
    expect(at).toEqual({ x: 300 + BESIDE, y: -10 });
  });

  it("is over the foot of a picture that fills the slide, and nowhere for words that do", () => {
    const thing = { x: 0, y: 0, w: 800, h: 450 };
    expect(placeBar({ thing, size, area, words: [] })).toBeNull();
    expect(placeBar({ thing, size, area, words: [], mayCover: true })).toEqual({ x: 300, y: 450 - 36 - BESIDE });
  });

  it("is not there for a thing that is scrolled out of view", () => {
    expect(placeBar({ thing: { x: 300, y: 900, w: 100, h: 50 }, size, area, words: [], mayCover: true })).toBeNull();
  });
});
