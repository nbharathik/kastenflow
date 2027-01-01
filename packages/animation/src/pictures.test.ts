import { afterEach, expect, it, vi } from "vitest";

import { paint } from "./pictures";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("draws a moment at its own size and lets the canvas make it larger: WebKit would leave what a program places on a page of its own as small as it is", async () => {
  const sources: string[] = [];
  const drawn: number[][] = [];
  vi.stubGlobal("Image", class {
    onload: (() => void) | null = null;
    set src(value: string) {
      sources.push(decodeURIComponent(value));
      setTimeout(() => this.onload?.(), 0);
    }
  });
  const canvas = Object.assign(document.createElement("canvas"), { width: 1920, height: 1080 });
  vi.spyOn(canvas, "getContext").mockReturnValue({ clearRect() {}, drawImage: (_: unknown, ...at: number[]) => void drawn.push(at) } as never);

  await paint(canvas, '<rect/><foreignObject><img src="data:image/png;base64,AA=="/></foreignObject>', { width: 960, height: 540 }, null);
  expect(sources[0]).toMatch(/<svg [^>]*width="960" height="540"><rect\/>/);
  // And its pictures with it, not a moment later.
  expect(sources[0]).toContain('<img decoding="sync" src=');
  expect(sources[0]).not.toContain("viewBox");
  expect(drawn).toEqual([[0, 0, 1920, 1080]]);
});
