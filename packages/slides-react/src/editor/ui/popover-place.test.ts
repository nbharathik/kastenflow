// @vitest-environment jsdom
// Where a menu opens: beside what opened it and never over it, however low the window.

import { beforeEach, describe, expect, it } from "vitest";

import { type Anchor, placeFor, pointAnchor } from "./Popover.tsx";

/** A name in the bar of menus. */
const name: Anchor = { left: 300, top: 44, right: 340, bottom: 72 };

beforeEach(() => Object.assign(window, { innerWidth: 1200, innerHeight: 700 }));

describe("a menu from a button", () => {
  it("opens under it where it fits, and over it where only that has room", () => {
    expect(placeFor(name, false, 260, 400)).toMatchObject({ left: 300, top: 76, up: false });
    const low = { left: 300, top: 640, right: 340, bottom: 668 };
    expect(placeFor(low, false, 260, 400)).toMatchObject({ top: 640 - 4 - 400, up: true });
  });

  it("scrolls at the side with more room when it fits nowhere, and leaves the button free", () => {
    for (const height of [850, 700, 600]) {
      Object.assign(window, { innerHeight: height });
      const at = placeFor(name, false, 260, 900);
      expect(at).toMatchObject({ top: 76, up: false, most: height - 4 - 76 });
    }
    const low = { left: 300, top: 500, right: 340, bottom: 528 };
    const at = placeFor(low, false, 260, 900);
    expect(at).toMatchObject({ top: 4, up: true });
    expect(at.top + at.most).toBeLessThan(low.top);
  });

  it("stays in the window at its right edge", () => {
    expect(placeFor({ ...name, left: 1150, right: 1180 }, false, 260, 100).left).toBe(1200 - 260 - 4);
  });
});

describe("a menu from a menu, and at a point", () => {
  it("is moved up only as far as the bar the first menu came from", () => {
    const row = { left: 304, top: 500, right: 560, bottom: 528 };
    expect(placeFor(row, true, 220, 300, 76)).toMatchObject({ left: 560, top: 700 - 4 - 300 });
    expect(placeFor(row, true, 220, 900, 76)).toMatchObject({ top: 76, most: 700 - 4 - 76 });
  });

  it("is moved up from a right click when neither side has room for all of it", () => {
    expect(placeFor(pointAnchor(100, 400), false, 220, 200)).toMatchObject({ left: 100, top: 404 });
    expect(placeFor(pointAnchor(100, 600), false, 220, 200)).toMatchObject({ top: 600 - 4 - 200, up: true });
    expect(placeFor(pointAnchor(100, 400), false, 220, 600)).toMatchObject({ top: 700 - 4 - 600, up: false });
  });
});
