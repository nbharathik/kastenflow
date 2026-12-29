import { describe, expect, it } from "vitest";

import { boxForCrop, cropEdge, mirrored, movePicture, wholePicture } from "./crop.ts";

const box = { x: 100, y: 50, w: 400, h: 200 };

describe("cropping by dragging an edge", () => {
  it("hides more of the picture and shrinks the box to what shows, the opposite edge staying put", () => {
    const out = cropEdge(box, null, "left", 200);
    expect(out.crop).toEqual({ left: 0.25, top: 0, right: 0, bottom: 0 });
    expect(out.box).toEqual({ x: 200, y: 50, w: 300, h: 200 });
  });

  it("keeps the picture's size when a second crop follows the first", () => {
    const first = cropEdge(box, null, "left", 200);
    const second = cropEdge(first.box, first.crop, "right", 400);
    expect(second.box).toEqual({ x: 200, y: 50, w: 200, h: 200 });
    expect(wholePicture(second.box, second.crop)).toEqual(box);
  });

  it("shows more again when the edge is dragged out, and no crop is none", () => {
    const first = cropEdge(box, null, "top", 100);
    const back = cropEdge(first.box, first.crop, "top", 0);
    expect(back.crop).toBeNull();
    expect(back.box).toEqual(box);
  });

  it("leaves a sliver of the picture whatever the drag", () => {
    const out = cropEdge(box, null, "right", -5000);
    expect(out.crop?.right).toBe(0.95);
    expect(out.box.w).toBe(20);
  });
});

describe("the picture behind its frame", () => {
  const cut = { left: 0.25, top: 0, right: 0.25, bottom: 0 };

  it("moves as far as there is picture to show, and the frame stays the same size", () => {
    expect(movePicture(box, cut, 80, 0)).toEqual({ left: 0.15, top: 0, right: 0.35, bottom: 0 });
    expect(movePicture(box, cut, 5000, 30)).toEqual({ left: 0, top: 0, right: 0.5, bottom: 0 });
    expect(movePicture(box, null, 50, 50)).toBeNull();
  });

  it("has a mirrored picture's crop turned over, and back the same way", () => {
    const crop = { left: 0.1, top: 0.2, right: 0, bottom: 0 };
    expect(mirrored(crop, { flipH: true })).toEqual({ left: 0, top: 0.2, right: 0.1, bottom: 0 });
    expect(mirrored(mirrored(crop, { flipH: true, flipV: true }), { flipH: true, flipV: true })).toEqual(crop);
  });

  it("keeps its size and place when the crop is typed, or taken off", () => {
    const half = { left: 0.5, top: 0, right: 0, bottom: 0 };
    expect(boxForCrop(box, {}, half)).toEqual({ x: 300, y: 50, w: 200, h: 200 });
    expect(boxForCrop(box, { flipH: true }, half)).toEqual({ x: 100, y: 50, w: 200, h: 200 });
    expect(boxForCrop({ x: 300, y: 50, w: 200, h: 200 }, { crop: half }, null)).toEqual(box);
  });

  it("does not jump when it is turned: a quarter turn puts what was cut from the left above", () => {
    const next = boxForCrop(box, { rotation: 90 }, { left: 0.5, top: 0, right: 0, bottom: 0 });
    // The middle was at 300, 150; what is left is the lower half of the upright picture.
    expect([next.x + next.w / 2, next.y + next.h / 2]).toEqual([300, 250]);
  });
});
