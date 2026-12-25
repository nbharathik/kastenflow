import { describe, expect, it } from "vitest";

import { placeInside } from "./stay-inside";

const pane = { left: 240, top: 40, width: 360, height: 600 };
const card = { width: 300, height: 180 };
const spot = (left: number, top: number, width = 0, height = 14) => ({ left, top, width, height });

describe("a panel at a spot in a pane", () => {
  it("stands under the spot, in the middle of it", () => {
    expect(placeInside(spot(420, 100), card, pane)).toMatchObject({ left: 270, top: 122, out: false });
  });

  it("is moved sideways at the pane's edges, not the window's", () => {
    expect(placeInside(spot(250, 100), card, pane).left).toBe(248);
    expect(placeInside(spot(595, 100), card, pane).left).toBe(600 - 8 - 300);
  });

  it("opens upwards near the bottom", () => {
    expect(placeInside(spot(420, 600), card, pane).top).toBe(600 - 8 - 180);
  });

  it("stays inside a pane too low for it on either side, and says how tall it may be", () => {
    const low = { ...pane, height: 200 };
    const at = placeInside(spot(420, 120), { width: 300, height: 400 }, low);
    expect(at).toMatchObject({ top: 48, maxHeight: 184 });
  });

  it("knows when the spot has left the view", () => {
    expect(placeInside(spot(420, 10), card, pane).out).toBe(true);
    expect(placeInside(spot(420, 660), card, pane).out).toBe(true);
    // A tall one that still reaches in is there.
    expect(placeInside(spot(420, 0, 0, 80), card, pane).out).toBe(false);
  });
});
