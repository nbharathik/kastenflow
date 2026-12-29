import { beforeEach, describe, expect, it } from "vitest";

import { cornerAt, keepPlace, limitsIn, otherCorners, PLACE_KEY, POPUP, readPlace, resized, sizeIn } from "./popup-place";

const area = { width: 1100, height: 700 };

beforeEach(() => localStorage.clear());

describe("the pop-up's place", () => {
  it("is the lower right corner until the person moves it, and is remembered", () => {
    expect(readPlace()).toEqual({ corner: "br", width: POPUP.width, height: POPUP.height });
    keepPlace({ corner: "tl", width: 420, height: 400 });
    expect(readPlace()).toEqual({ corner: "tl", width: 420, height: 400 });
  });

  it("takes anything that is stored", () => {
    for (const bad of ["{", "3", '{"corner":"middle","width":"wide","height":-4}']) {
      localStorage.setItem(PLACE_KEY, bad);
      const { corner, width, height } = readPlace();
      expect(corner).toBe("br");
      expect(width).toBe(POPUP.width);
      expect(height).toBeGreaterThanOrEqual(POPUP.minHeight);
    }
  });

  it("fits into a small window", () => {
    const small = { width: 640, height: 420 };
    const size = sizeIn({ corner: "br", width: 700, height: 900 }, small, true);
    expect(size.width).toBeLessThanOrEqual(small.width);
    expect(size.height).toBeLessThanOrEqual(small.height);
    expect(size.height).toBeGreaterThan(300);
    expect(limitsIn(area, "br", true).maxHeight).toBeLessThan(limitsIn(area, "br", false).maxHeight);
  });

  it("names the corners beside its own, for the menu", () => {
    expect(otherCorners("br").map((c) => [c.label, c.corner])).toEqual([["Move to the left", "bl"], ["Move to the top", "tr"]]);
    expect(otherCorners("tl").map((c) => [c.label, c.corner])).toEqual([["Move to the right", "tr"], ["Move to the bottom", "bl"]]);
  });

  it("goes to the nearest corner, and grows away from the one it stands in", () => {
    expect(cornerAt(900, 600, area)).toBe("br");
    expect(cornerAt(100, 100, area)).toBe("tl");
    expect(resized({ corner: "br", width: 400, height: 400 }, -50, -20, area, false)).toMatchObject({ width: 450, height: 420 });
    expect(resized({ corner: "tl", width: 400, height: 400 }, 50, 20, area, false)).toMatchObject({ width: 450, height: 420 });
    expect(resized({ corner: "tl", width: 400, height: 400 }, -900, -900, area, false)).toMatchObject({ width: POPUP.minWidth, height: POPUP.minHeight });
  });
});
