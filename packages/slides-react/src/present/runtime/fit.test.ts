import type { RevealApi } from "reveal.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import presentCss from "../present.css?raw";
import { fitScale, fitTransform, keepFit } from "./fit.js";

const deck = { w: 960, h: 540 };

describe("the scale a slide is shown at", () => {
  it("is the largest one that fits, to the fourth decimal", () => {
    // 2560 / 960 = 2.6667: reveal.js rounds to 2.67, which is 2563 px on a screen of 2560.
    expect(fitScale({ w: 2560, h: 1440 }, deck)).toBe(2.6667);
    expect(fitScale({ w: 3840, h: 2160 }, deck)).toBe(4);
    expect(fitScale({ w: 1920, h: 1080 }, deck)).toBe(2);
    // A screen of another shape: the narrower side counts.
    expect(fitScale({ w: 1920, h: 1200 }, deck)).toBe(2);
    expect(fitScale({ w: 1600, h: 1200 }, deck)).toBe(1.6667);
  });

  it("fills a screen that is a fraction of a pixel wider or taller than the slide's own shape, so that no grey line is left down its edge", () => {
    // 768 / 540 would leave a third of a pixel at each side of a screen 1366 px wide.
    const laptop = fitScale({ w: 1366, h: 768 }, deck) as number;
    expect(deck.w * laptop).toBeGreaterThanOrEqual(1366);
    expect(deck.h * laptop).toBeLessThan(769);
    // And one that is a pixel or more off has its bars.
    expect(fitScale({ w: 1370, h: 768 }, deck)).toBe(1.4223);
  });

  it("covers one dot more where the middle of the screen lies between two of its dots, so that no half dot stays open at the top or the left", () => {
    // A window 969 px high, with bars at its sides; and one 1707 px wide, a third of a pixel wider than the slide's own shape.
    expect(deck.h * (fitScale({ w: 1920, h: 969 }, deck) as number)).toBeGreaterThanOrEqual(970);
    const both = fitScale({ w: 1707, h: 960 }, deck) as number;
    expect(deck.w * both).toBeGreaterThanOrEqual(1708);
    expect(deck.w * both).toBeLessThan(1709);
    // What counts is the dots of the screen, not the pixels of the page: 775.2 px at 125% are 969 of them, and 1707 px at 200% are 3414.
    expect(deck.h * 1.25 * (fitScale({ w: 1536, h: 775.2 }, deck, 0.05, 10, 1.25) as number)).toBeGreaterThanOrEqual(970);
    expect(deck.w * 2 * (fitScale({ w: 1707, h: 960 }, deck, 0.05, 10, 2) as number)).toBeLessThan(3415);
  });

  it("never cuts a pixel off the slide on a screen of an even number of dots, and leaves none of the screen's narrower side", () => {
    for (let w = 200; w <= 7680; w += 38) {
      for (const h of [480, 720, 900, 1080, 1200, 1440, 1600, 2160, 4320]) {
        const s = fitScale({ w, h }, deck, 0.01, 20);
        expect(s).not.toBeNull();
        const left = [w - deck.w * (s as number), h - deck.h * (s as number)];
        expect(Math.min(...left)).toBeGreaterThan(-1);
        expect(Math.min(...left)).toBeLessThanOrEqual(1e-3);
        // What is left at the other side is nothing at all, or a bar that is one.
        expect(Math.max(...left) <= 1e-3 || Math.max(...left) > 0.8).toBe(true);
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
        const s = fitScale(view, deck, 0.05, 10, ratio) as number;
        const where = `${screen.name} at ${ratio * 100}%`;
        // One side is full: the slide is never a small one in the middle.
        const fullSide = Math.max((deck.w * s) / view.w, (deck.h * s) / view.h);
        expect(fullSide, where).toBeGreaterThanOrEqual(1 - 1e-9);
        // And in the screen's own dots it is not one over the screen at either side.
        const device = Math.max(deck.w * s * ratio - screen.w, deck.h * s * ratio - screen.h);
        expect(device, where).toBeLessThan(1);
      }
    }
    // An ultrawide screen is letterboxed at the sides, never cropped.
    const wide = fitScale({ w: 3440, h: 1440 }, deck) as number;
    expect(deck.h * wide).toBeCloseTo(1440, 0);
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
    expect(fitTransform("translate(-50%, -50%) scale(2.67)", view, deck)).toBe("translate(-50%, -50%) scale(2.6667)");
    expect(fitTransform("translate(-50%, -50%) scale(2.67) translate(0px, 10px) scale(0.5)", view, deck)).toBe(
      "translate(-50%, -50%) scale(2.6667) translate(0px, 10px) scale(0.5)",
    );
  });

  it("is left alone when it already fits, when there is no layout in it, or when it is the overview's alone", () => {
    expect(fitTransform("translate(-50%, -50%) scale(2.6667)", view, deck)).toBeNull();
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
  root.getBoundingClientRect = () => new DOMRect(0, 0, size.w, size.h);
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
    expect(slides.style.transform).toBe("translate(-50%, -50%) scale(2.6667)");
    // reveal.js puts its own transform back with the next layout.
    slides.style.transform = "translate(-50%, -50%) scale(2.67)";
    await settled();
    expect(slides.style.transform).toBe("translate(-50%, -50%) scale(2.6667)");
    stop();
    slides.style.transform = "translate(-50%, -50%) scale(2.67)";
    await settled();
    expect(slides.style.transform).toBe("translate(-50%, -50%) scale(2.67)");
  });

  it("asks the screen how many dots it has to a pixel", async () => {
    vi.stubGlobal("devicePixelRatio", 1.25);
    const { reveal, slides } = fakeReveal({ w: 1536, h: 775.2 });
    const stop = keepFit(reveal, () => deck);
    slides.style.transform = "translate(-50%, -50%) scale(1.44)";
    await settled();
    // 776 px, which are 970 dots.
    expect(slides.style.transform).toBe("translate(-50%, -50%) scale(1.4371)");
    stop();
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
