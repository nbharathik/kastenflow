// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { svgSizeOf, svgTwins } from "./svg-twins.ts";

const text = (value: string) => new TextEncoder().encode(value);
const PNG = new Uint8Array([137, 80, 78, 71]);
const icon = text('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 12"><path d="M0 0h24v12z"/></svg>');

describe("the size of an SVG", () => {
  it("is its width and height, else its view box, else a square", () => {
    expect(svgSizeOf('<svg width="40" height="20px" viewBox="0 0 1 1">')).toEqual({ w: 40, h: 20 });
    expect(svgSizeOf('<svg viewBox="0 0 24 12">')).toEqual({ w: 24, h: 12 });
    expect(svgSizeOf('<svg viewBox="0,0,10.5,3">')).toEqual({ w: 10.5, h: 3 });
    expect(svgSizeOf('<svg width="50%" height="auto">')).toEqual({ w: 96, h: 96 });
    expect(svgSizeOf("<svg>")).toEqual({ w: 96, h: 96 });
  });
});

describe("the PNG beside an SVG, for a PowerPoint file", () => {
  it("is drawn from an SVG that has none, and put under the name the exporter looks for first", async () => {
    const found = new Map([["assets/icons/star.svg", icon]]);
    const raster = vi.fn().mockResolvedValue(PNG);
    await svgTwins(found, async () => undefined, raster);
    expect(found.get("assets/icons/star.svg.png")).toBe(PNG);
    // The picture is drawn at a size of 24:12, large enough to look sharp on a slide.
    const [, w, h] = raster.mock.calls[0]!;
    expect(w / h).toBe(2);
    expect(w).toBeGreaterThanOrEqual(512);
  });

  it("takes the PNG the host has beside it (`figure.svg.png` or `figure.png`) before drawing one", async () => {
    const found = new Map([
      ["a.svg", icon],
      ["b.svg", icon],
    ]);
    const read = vi.fn(async (path: string) => (path === "a.svg.png" ? PNG : path === "b.png" ? new Uint8Array([1, 2, 3, 4]) : undefined));
    const raster = vi.fn();
    await svgTwins(found, read, raster);
    expect(found.get("a.svg.png")).toBe(PNG);
    expect(found.get("b.png")).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect(found.has("b.svg.png")).toBe(false);
    expect(raster).not.toHaveBeenCalled();
  });

  it("leaves an SVG alone that already has its PNG among the pictures, and every picture that is not an SVG", async () => {
    const found = new Map<string, Uint8Array>([
      ["a.svg", icon],
      ["a.png", PNG],
      ["photo.png", PNG],
      ["clip.webm", new Uint8Array([1])],
    ]);
    const raster = vi.fn();
    await svgTwins(found, async () => undefined, raster);
    expect([...found.keys()]).toEqual(["a.svg", "a.png", "photo.png", "clip.webm"]);
    expect(raster).not.toHaveBeenCalled();
  });

  it("does without when the browser cannot draw the SVG: no picture, no failure", async () => {
    const found = new Map([["a.svg", icon]]);
    await svgTwins(found, async () => undefined, async () => null);
    expect([...found.keys()]).toEqual(["a.svg"]);
    await svgTwins(found, async () => undefined, async () => {
      throw new Error("tainted");
    });
    expect([...found.keys()]).toEqual(["a.svg"]);
  });
});
