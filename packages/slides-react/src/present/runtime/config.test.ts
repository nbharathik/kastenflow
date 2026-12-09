import { describe, expect, it } from "vitest";

import { revealConfig } from "./config.js";

describe("the settings a show starts with", () => {
  const size = { w: 960, h: 540 };

  it("hides the mouse after 2 s at rest, and stops at the last slide, until the deck says otherwise", () => {
    const plain = revealConfig(size) as Record<string, unknown>;
    expect(plain.hideInactiveCursor).toBe(true);
    expect(plain.hideCursorTime).toBe(2000);
    expect(plain.loop).toBe(false);
    expect(plain.autoSlide).toBe(0);
  });

  // reveal.js's own rule: the largest scale that fits the box with the aspect kept, held between minScale and maxScale.
  // The window's CSS size is the screen's pixels divided by the Windows scaling (devicePixelRatio).
  const scaleOn = (pixels: { w: number; h: number }, ratio: number, slide = size) => {
    const config = revealConfig(slide) as { minScale: number; maxScale: number };
    const fit = Math.min(pixels.w / ratio / slide.w, pixels.h / ratio / slide.h);
    return Math.min(Math.max(fit, config.minScale), config.maxScale);
  };

  it("fills big screens: the slide is as large as fits at every size and scaling, never held back by maxScale", () => {
    for (const pixels of [{ w: 3840, h: 2160 }, { w: 5120, h: 2880 }, { w: 7680, h: 4320 }]) {
      for (const ratio of [1, 1.25, 1.5, 2]) {
        const fit = Math.min(pixels.w / ratio / size.w, pixels.h / ratio / size.h);
        expect(scaleOn(pixels, ratio)).toBeCloseTo(fit, 6);
      }
    }
  });

  it("keeps the slide's aspect (letterbox on the short side only)", () => {
    const fit = scaleOn({ w: 3840, h: 1600 }, 1);
    expect(size.w * fit).toBeLessThanOrEqual(3840);
    expect(size.h * fit).toBeCloseTo(1600, 6);
  });

  it("takes a deck's loop and its seconds per slide (a kiosk)", () => {
    const kiosk = revealConfig(size, { loop: true, autoSlide: 8000 }) as Record<string, unknown>;
    expect(kiosk.loop).toBe(true);
    expect(kiosk.autoSlide).toBe(8000);
  });
});
