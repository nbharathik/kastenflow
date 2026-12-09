import { describe, expect, it } from "vitest";

import { officePictures } from "./svg-twins.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 2]);
const GIF = new TextEncoder().encode("GIF89a");
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
const WEBP = new TextEncoder().encode("RIFF0000WEBP");
const BMP = new TextEncoder().encode("BM000000");

describe("pictures for PowerPoint", () => {
  it("redraws the kinds PowerPoint cannot hold as PNG under the same name, and leaves the others", async () => {
    const found = new Map([["a.png", PNG], ["b.jpg", JPEG], ["c.gif", GIF], ["d.svg", SVG], ["e.webp", WEBP], ["f.bmp", BMP]]);
    await officePictures(found, async () => PNG);
    expect(found.get("e.webp")).toBe(PNG);
    expect(found.get("f.bmp")).toBe(PNG);
    expect(found.get("b.jpg")).toBe(JPEG);
    expect(found.get("c.gif")).toBe(GIF);
    expect(found.get("d.svg")).toBe(SVG);
  });

  it("keeps a picture the browser cannot read, so the file can say so", async () => {
    const found = new Map([["e.webp", WEBP]]);
    await officePictures(found, async () => null);
    expect(found.get("e.webp")).toBe(WEBP);
  });
});
