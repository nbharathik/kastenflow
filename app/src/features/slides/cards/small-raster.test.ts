import { afterEach, expect, it, vi } from "vitest";

import { smallRaster } from "./small-raster";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("draws a slide at its own size and lets the canvas make it small: WebKit would leave what is placed on the slide as large as it is", async () => {
  const sources: string[] = [];
  const drawn: number[][] = [];
  vi.stubGlobal("Image", class {
    onload: (() => void) | null = null;
    set src(value: string) {
      sources.push(decodeURIComponent(value));
      setTimeout(() => this.onload?.(), 0);
    }
  });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: (_: unknown, ...at: number[]) => void drawn.push(at) } as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob([new Uint8Array([1])])));

  expect(await smallRaster('<b>Lamps</b><img src="data:image/png;base64,AA==">', "b{}", 960, 540, 0.5)).not.toBeNull();
  expect(sources[0]).toContain('<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540"><foreignObject width="960" height="540">');
  expect(drawn).toEqual([[0, 0, 480, 270]]);
  // Its pictures at the same moment: WebKit would draw a large one later, when the canvas is done.
  expect(sources[0]).toContain('decoding="sync"');
});
