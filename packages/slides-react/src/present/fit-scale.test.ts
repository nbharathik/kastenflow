import type { RevealApi } from "reveal.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { fitScale, fitTransform, keepFit } from "./fit-scale.ts";
import presentCss from "./present.css?raw";

const deck = { w: 960, h: 540 };

describe("the scale a slide is shown at", () => {
  it("is the largest one that fits, rounded down, never up", () => {
    // 2560 / 960 = 2.6667: reveal.js rounds to 2.67 (2563 px on a 2560 px screen); this stops at 2.6666.
    expect(fitScale({ w: 2560, h: 1440 }, deck)).toBe(2.6666);
    expect(fitScale({ w: 3840, h: 2160 }, deck)).toBe(4);
    expect(fitScale({ w: 1920, h: 1080 }, deck)).toBe(2);
    // A screen of another shape: the narrower side counts.
    expect(fitScale({ w: 1920, h: 1200 }, deck)).toBe(2);
    expect(fitScale({ w: 1600, h: 1200 }, deck)).toBe(1.6666);
  });

  it("never makes the slide wider or taller than the screen, whatever the screen", () => {
    for (let w = 200; w <= 7680; w += 37) {
      for (const h of [480, 720, 900, 1080, 1200, 1440, 1600, 2160, 4320]) {
        const s = fitScale({ w, h }, deck, 0.01, 20);
        expect(s).not.toBeNull();
        expect(deck.w * (s as number)).toBeLessThanOrEqual(w);
        expect(deck.h * (s as number)).toBeLessThanOrEqual(h);
        // And it fills all but a rounding: within 0.0002 of the exact fit.
        expect(Math.min(w / deck.w, h / deck.h) - (s as number)).toBeLessThan(0.0002);
      }
    }
  });

  it("fills 1440p, 4K, 5K and ultrawide screens at 100, 125, 150 and 200% scaling: as large as fits, aspect kept, letterbox on the short side only", () => {
    const screens = [
      { name: "1440p", w: 2560, h: 1440 },
      { name: "4K", w: 3840, h: 2160 },
      { name: "5K", w: 5120, h: 2880 },
      { name: "ultrawide", w: 3440, h: 1440 },
      { name: "super ultrawide", w: 5120, h: 1440 },
    ];
    for (const screen of screens) {
      for (const ratio of [1, 1.25, 1.5, 2]) {
        // The window's CSS size is the screen's pixels over the Windows scaling.
        const view = { w: screen.w / ratio, h: screen.h / ratio };
        const s = fitScale(view, deck, 0.05, 10) as number;
        const where = `${screen.name} at ${ratio * 100}%`;
        expect(deck.w * s, where).toBeLessThanOrEqual(view.w + 1e-6);
        expect(deck.h * s, where).toBeLessThanOrEqual(view.h + 1e-6);
        // One side is full (to a rounding of 0.0001 of a scale): the slide is never a small one in the middle.
        const fullSide = Math.max((deck.w * s) / view.w, (deck.h * s) / view.h);
        expect(fullSide, where).toBeGreaterThan(0.9998);
        // And in device pixels it is within a pixel or two of the screen on that side.
        const device = Math.max(deck.w * s * ratio - screen.w, deck.h * s * ratio - screen.h);
        expect(device, where).toBeLessThanOrEqual(1e-6);
      }
    }
    // An ultrawide screen is letterboxed at the sides, never cropped.
    const wide = fitScale({ w: 3440, h: 1440 }, deck) as number;
    expect(deck.h * wide).toBeGreaterThan(1439.9);
    expect(deck.w * wide).toBeLessThan(3440);
  });

  it("keeps to the scales reveal.js is set to, and has none for a screen with no size yet", () => {
    expect(fitScale({ w: 100000, h: 100000 }, deck, 0.05, 10)).toBe(10);
    expect(fitScale({ w: 10, h: 10 }, deck, 0.05, 10)).toBe(0.05);
    expect(fitScale({ w: 0, h: 0 }, deck)).toBeNull();
    expect(fitScale({ w: 1920, h: 1080 }, { w: 0, h: 0 })).toBeNull();
  });
});

describe("the transform reveal.js lays on the slides", () => {
  const view = { w: 2560, h: 1440 };

  it("has its rounded-up scale replaced, and what follows it kept", () => {
    expect(fitTransform("translate(-50%, -50%) scale(2.67)", view, deck)).toBe("translate(-50%, -50%) scale(2.6666)");
    expect(fitTransform("translate(-50%, -50%) scale(2.67) translate(0px, 10px) scale(0.5)", view, deck)).toBe(
      "translate(-50%, -50%) scale(2.6666) translate(0px, 10px) scale(0.5)",
    );
  });

  it("is left alone when it already fits, when there is no layout in it, or when it is the overview's alone", () => {
    expect(fitTransform("translate(-50%, -50%) scale(2.6666)", view, deck)).toBeNull();
    expect(fitTransform("", view, deck)).toBeNull();
    expect(fitTransform("translate(0px, 0px) scale(0.1)", view, deck)).toBeNull();
    expect(fitTransform("translate(-50%, -50%) scale(2.67)", { w: 0, h: 0 }, deck)).toBeNull();
  });
});

describe("the stylesheet of a show", () => {
  it("puts no 3D layer under the slides, so that text is drawn sharp at the screen's own resolution", () => {
    expect(presentCss).toMatch(/\.ks-show \.reveal \.slides[^{]*\{[^}]*perspective:\s*none/);
    expect(presentCss).toMatch(/\.ks-show \.reveal \.slides > section[^{]*\{[^}]*perspective:\s*none/);
  });
});

/** The parts of reveal.js that keeping the fit touches, with a screen of the size asked for. */
function fakeReveal(size: { w: number; h: number }) {
  const root = document.createElement("div");
  const slides = document.createElement("div");
  root.append(slides);
  document.body.append(root);
  Object.defineProperty(root, "offsetWidth", { get: () => size.w });
  Object.defineProperty(root, "offsetHeight", { get: () => size.h });
  const layout = vi.fn();
  const reveal = { getSlidesElement: () => slides, getRevealElement: () => root, layout } as unknown as RevealApi;
  return { reveal, slides, root, layout };
}

const settled = () => new Promise<void>((done) => setTimeout(done, 0));

describe("keeping the slide inside the screen", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("corrects the scale whenever reveal.js lays the slides out, and not when they are laid out again at the same size", async () => {
    const { reveal, slides } = fakeReveal({ w: 2560, h: 1440 });
    const stop = keepFit(reveal, () => deck);
    slides.style.transform = "translate(-50%, -50%) scale(2.67)";
    await settled();
    expect(slides.style.transform).toBe("translate(-50%, -50%) scale(2.6666)");
    // reveal.js puts its own transform back with the next layout.
    slides.style.transform = "translate(-50%, -50%) scale(2.67)";
    await settled();
    expect(slides.style.transform).toBe("translate(-50%, -50%) scale(2.6666)");
    stop();
    slides.style.transform = "translate(-50%, -50%) scale(2.67)";
    await settled();
    expect(slides.style.transform).toBe("translate(-50%, -50%) scale(2.67)");
  });

  it("follows a deck whose size changed", async () => {
    const { reveal, slides } = fakeReveal({ w: 1920, h: 1080 });
    let size = deck;
    const stop = keepFit(reveal, () => size);
    size = { w: 1280, h: 720 };
    slides.style.transform = "translate(-50%, -50%) scale(1.5)";
    await settled();
    expect(slides.style.transform).toBe("translate(-50%, -50%) scale(1.5)");
    slides.style.transform = "translate(-50%, -50%) scale(1.51)";
    await settled();
    expect(slides.style.transform).toBe("translate(-50%, -50%) scale(1.5)");
    stop();
  });

  it("lays the slides out again when the window changes size (full screen, another display or scale), and not after the show", () => {
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => (run(), 1));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    let notify: () => void = () => {};
    const unobserve = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(run: () => void) {
          notify = run;
        }
        observe() {}
        disconnect() {
          unobserve();
        }
      },
    );
    const { reveal, layout } = fakeReveal({ w: 1920, h: 1080 });
    const stop = keepFit(reveal, () => deck);
    layout.mockClear();
    notify();
    expect(layout).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event("fullscreenchange"));
    expect(layout).toHaveBeenCalledTimes(2);
    stop();
    expect(unobserve).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new Event("fullscreenchange"));
    expect(layout).toHaveBeenCalledTimes(2);
  });

  it("lays the slides out again when the display's pixel density changes", () => {
    vi.stubGlobal("requestAnimationFrame", (run: () => void) => (run(), 1));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const listeners: (() => void)[] = [];
    const queries: string[] = [];
    vi.stubGlobal("matchMedia", (query: string) => {
      queries.push(query);
      return {
        addEventListener: (_: string, run: () => void) => listeners.push(run),
        removeEventListener: (_: string, run: () => void) => listeners.splice(listeners.indexOf(run), 1),
      };
    });
    const { reveal, layout } = fakeReveal({ w: 1920, h: 1080 });
    const stop = keepFit(reveal, () => deck);
    expect(queries).toHaveLength(1);
    layout.mockClear();
    listeners[0]?.();
    expect(layout).toHaveBeenCalledTimes(1);
    // The next change is watched for at the new density.
    expect(queries).toHaveLength(2);
    expect(listeners).toHaveLength(1);
    stop();
    expect(listeners).toHaveLength(0);
  });
});
