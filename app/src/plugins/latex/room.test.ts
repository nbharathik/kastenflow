import { describe, expect, it } from "vitest";

import { MIN_TEXT, roomFor } from "./room";

const wanted = { treeOpen: true, treeWidth: 200, previewWidth: 480, asked: false };

describe("roomFor", () => {
  it("leaves everything as chosen in a wide window, and before it is measured", () => {
    expect(roomFor(1126, wanted)).toEqual({ files: true, turns: false, previewWidth: 480 });
    expect(roomFor(0, wanted)).toEqual({ files: true, turns: false, previewWidth: 480 });
  });

  it("always leaves the text its width: the PDF gets narrower, then the files make way", () => {
    expect(roomFor(960, wanted)).toEqual({ files: true, turns: false, previewWidth: 440 });
    expect(roomFor(660, wanted)).toEqual({ files: false, turns: false, previewWidth: 340 });
    for (let width = 580; width < 2000; width += 10) expect(width - 0 - roomFor(width, { ...wanted, treeOpen: false }).previewWidth).toBeGreaterThanOrEqual(MIN_TEXT);
  });

  it("lets text and PDF take turns when they do not fit, or when the files are asked for", () => {
    expect(roomFor(500, wanted).turns).toBe(true);
    expect(roomFor(660, { ...wanted, asked: true })).toMatchObject({ files: true, turns: true });
  });
});
