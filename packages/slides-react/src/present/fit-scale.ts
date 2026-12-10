// Keeping the slide inside the screen it is shown on. reveal.js scales the slides to fit and rounds the scale to the nearest hundredth,
// which can come out larger than the screen (960 wide at 2.67 is 2563 px on a screen 2560 px wide, so the edges are cut off), and it
// only lays them out again when the page's window is resized. Here the scale is rounded down instead, and the slides are laid out again
// when the window changes in a way that sends no resize (the window going full screen, moving to a display of another density).

import type { RevealApi } from "reveal.js";

export interface Size {
  w: number;
  h: number;
}

/** The layout reveal.js puts first in the transform of the slides (the overview's, if there is one, follows it). */
const LAYOUT = /^translate\(-50%, -50%\) scale\(([\d.]+)\)/;

/**
 * The scale at which a slide of `deck` units fills `view` pixels as far as it can without passing an edge: the narrower side's fit,
 * rounded down at the fourth decimal (so it is never more than the screen, where reveal.js's rounding to a hundredth can be).
 * Null while the screen or the slide has no size.
 */
export function fitScale(view: Size, deck: Size, min = 0.05, max = 10): number | null {
  if (!(view.w > 0 && view.h > 0 && deck.w > 0 && deck.h > 0)) return null;
  const exact = Math.min(view.w / deck.w, view.h / deck.h);
  return Math.floor(Math.min(Math.max(exact, min), max) * 10000) / 10000;
}

/**
 * The transform of the slides with the scale that fits, or null when it already is that, or has no layout in it (a slide at scale 1 has
 * none, and the overview has a transform of its own that is not touched).
 */
export function fitTransform(transform: string, view: Size, deck: Size, min?: number, max?: number): string | null {
  const found = LAYOUT.exec(transform);
  const fit = fitScale(view, deck, min, max);
  if (!found || fit === null || Math.abs(Number(found[1]) - fit) < 1e-9) return null;
  return transform.replace(LAYOUT, `translate(-50%, -50%) scale(${fit})`);
}

/**
 * Keeps the slides of `reveal` inside their screen (see above). `deck` is read when used: the slide's size may change during a show.
 * Returns how to stop.
 */
export function keepFit(reveal: RevealApi, deck: () => Size): () => void {
  const slides = reveal.getSlidesElement();
  const root = reveal.getRevealElement();
  // A reveal.js that has nothing on screen yet has nothing to keep in.
  if (!slides || !root) return () => {};
  const correct = (): void => {
    const next = fitTransform(slides.style.transform, { w: root.offsetWidth, h: root.offsetHeight }, deck());
    if (next) slides.style.transform = next;
  };
  // Whenever reveal.js lays the slides out it sets the transform again; the correction follows at once, before anything is drawn.
  const writes = new MutationObserver(correct);
  writes.observe(slides, { attributes: true, attributeFilter: ["style"] });

  let frame = 0;
  const relayout = (): void => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => reveal.layout());
  };
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(relayout);
  sizes?.observe(root);
  document.addEventListener("fullscreenchange", relayout);

  // A display of another density (the window moved to one, or the system's scale was changed) does not always resize the page.
  let density: MediaQueryList | null = null;
  const onDensity = (): void => {
    relayout();
    watchDensity();
  };
  const watchDensity = (): void => {
    density?.removeEventListener("change", onDensity);
    density = typeof window.matchMedia === "function" ? window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`) : null;
    density?.addEventListener("change", onDensity);
  };
  watchDensity();

  correct();
  // The window may still be taking its size as reveal.js starts: once more when it has.
  relayout();
  return () => {
    writes.disconnect();
    sizes?.disconnect();
    document.removeEventListener("fullscreenchange", relayout);
    density?.removeEventListener("change", onDensity);
    cancelAnimationFrame(frame);
  };
}
