import { describe, expect, it } from "vitest";

import { anchorAt, GAP, layoutOf, pageAt, topOf } from "./page-layout";

const A4 = { width: 595, height: 842 };

describe("the pages' places", () => {
  it("puts pages of different sizes one under another", () => {
    const layout = layoutOf(3, new Map([[2, { width: 842, height: 595 }]]), A4, 2);
    expect([...layout.tops]).toEqual([0, 1684 + GAP, 1684 + 1190 + 2 * GAP]);
    expect(layout.width).toBe(1684);
    expect(layout.height).toBe(1684 + 1190 + 1684 + 2 * GAP);
  });

  it("finds the page at a place", () => {
    const layout = layoutOf(1500, new Map(), A4, 1);
    expect(pageAt(layout, -10)).toBe(1);
    expect(pageAt(layout, 0)).toBe(1);
    expect(pageAt(layout, 861)).toBe(2);
    expect(pageAt(layout, 1e9)).toBe(1500);
  });

  it("keeps the point at the top through a zoom, and the point under the pointer", () => {
    const [small, large] = [layoutOf(12, new Map(), A4, 1), layoutOf(12, new Map(), A4, 1.75)];
    const top = small.tops[6]! + 300;
    const anchor = anchorAt(small, top);
    expect(anchor).toMatchObject({ page: 7, y: 300 });
    expect(topOf(large, anchor)).toBe(large.tops[6]! + 525);
    expect(anchorAt(large, topOf(large, anchor))).toMatchObject({ page: 7, y: 300 });
    const pointed = anchorAt(small, top, 200);
    expect(topOf(large, pointed) + 200).toBe(large.tops[6]! + 500 * 1.75);
  });

  it("keeps the place when a page above turns out to be another size", () => {
    const before = layoutOf(12, new Map(), A4, 1);
    const anchor = anchorAt(before, before.tops[6]! + 100);
    const after = layoutOf(12, new Map([[2, { width: 595, height: 400 }]]), A4, 1);
    expect(topOf(after, anchor)).toBe(after.tops[6]! + 100);
  });
});
