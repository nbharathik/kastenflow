import { beforeEach, describe, expect, it } from "vitest";

import { keepPlace, lastPlace, pixelsOf, placeAt } from "./reading-place";

/** Three pages under one another at a scale, 18 px apart, the second one lying down. */
const laid = (scale: number) => {
  let top = 22;
  return [842, 595, 842].map((points) => {
    const page = { top, height: points * scale };
    top += page.height + 18;
    return page;
  });
};

describe("a place in a PDF", () => {
  beforeEach(() => localStorage.clear());

  it("is the same line at every width", () => {
    const place = placeAt(laid(1), 22 + 842 + 18 + 595 / 4);
    expect(place).toBeCloseTo(2.25);
    for (const scale of [0.4, 0.73, 1.9]) {
      const y = pixelsOf(laid(scale), place)!;
      expect(y).toBeCloseTo(laid(scale)[1]!.top + (595 * scale) / 4);
      expect(placeAt(laid(scale), y)).toBeCloseTo(place);
    }
  });

  it("stays on its page above the first and in the gap after one", () => {
    expect(placeAt(laid(1), 0)).toBe(1);
    expect(Math.floor(placeAt(laid(1), 22 + 842 + 9))).toBe(1);
    expect(placeAt([], 40)).toBe(1);
    expect(pixelsOf(laid(1), 9.5)).toBeNull();
  });

  it("is kept, and one kept as a page alone is that page's top", () => {
    keepPlace("sources/a.pdf", 2.25);
    expect(lastPlace("sources/a.pdf")).toBe(2.25);
    expect(lastPlace("sources/b.pdf")).toBeNull();
    localStorage.setItem("kasten.readerPages", JSON.stringify({ "sources/b.pdf": 3 }));
    expect(lastPlace("sources/b.pdf")).toBe(3);
  });
});
