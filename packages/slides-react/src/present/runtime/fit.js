// Keeping the slide to the screen it is shown on, in the app and in the exported web page (which pastes this file in, so it has no
// imports). reveal.js scales the slides to fit and rounds the scale to the nearest hundredth, which can come out larger than the screen (960
// wide at 2.67 is 2563 px on a screen 2560 px wide, so the edges are cut off) or a few pixels short of it, and it only lays them out again
// when the page's window is resized. Here the scale is the one that fits, and the slides are laid out again when the window changes in a
// way that sends no resize (the window going full screen, moving to a display of another density).

/** The layout reveal.js puts first in the transform of the slides (the overview's, if there is one, follows it). */
const LAYOUT = /^translate\(-50%, -50%\) scale\(([\d.]+)\)/;

/**
 * A side of the screen, in pixels, as an even number of its own dots: one more where it is odd (a window 969 px high). The slide stands in
 * the middle of the screen, and the middle of an odd number lies between two dots; the browser takes the second of them, which would leave
 * half a dot open at the top or the left: a grey line beside a white slide.
 */
function evenDots(side, density) {
  // A side is measured to a fraction, which must not count as a dot of its own.
  const dots = Math.ceil(side * density - 0.02);
  return (dots + (dots % 2)) / density;
}

/**
 * The scale at which a slide of `deck` units fills `view` pixels as far as it can without passing an edge: the narrower side's fit. Where
 * less than a pixel would be left over at the other side (a 16:9 slide on a screen of 1366 by 768) it fills that too: the sliver would be a
 * grey line down the edge of the slide, and what goes past the screen is hardly more than that. Rounded up at the fourth decimal, for the
 * same reason. `density` is how many dots the screen has to a pixel. Null while the screen or the slide has no size.
 */
export function fitScale(view, deck, min = 0.05, max = 10, density = 1) {
  if (!(view.w > 0 && view.h > 0 && deck.w > 0 && deck.h > 0)) return null;
  const whole = Math.min(view.w / deck.w, view.h / deck.h);
  const over = Math.max(view.w - deck.w * whole, view.h - deck.h * whole);
  const across = evenDots(view.w, density) / deck.w;
  const down = evenDots(view.h, density) / deck.h;
  const wanted = over < 1 ? Math.max(across, down) : Math.min(across, down);
  // The small part taken off keeps a scale that is exact (2, for 1920 by 1080) from being rounded up by the way numbers are held.
  return Math.ceil(Math.min(Math.max(wanted, min), max) * 10000 - 1e-6) / 10000;
}

/**
 * The transform of the slides with the scale that fits, or null when it already is that, or has no layout in it (a slide at scale 1 has
 * none, and the overview has a transform of its own that is not touched).
 */
export function fitTransform(transform, view, deck, min, max, density) {
  const found = LAYOUT.exec(transform);
  const fit = fitScale(view, deck, min, max, density);
  if (!found || fit === null || Math.abs(Number(found[1]) - fit) < 1e-9) return null;
  return transform.replace(LAYOUT, `translate(-50%, -50%) scale(${fit})`);
}

/**
 * Keeps the slides of `reveal` to their screen (see above). `deck` is read when used: the slide's size may change during a show.
 * Returns how to stop.
 */
export function keepFit(reveal, deck) {
  const slides = reveal.getSlidesElement();
  const root = reveal.getRevealElement();
  // A reveal.js that has nothing on screen yet has nothing to keep in.
  if (!slides || !root) return () => {};
  const correct = () => {
    // Measured to the fraction: a window on a scaled display is not a whole number of pixels wide.
    const box = root.getBoundingClientRect();
    const next = fitTransform(slides.style.transform, { w: box.width, h: box.height }, deck(), undefined, undefined, window.devicePixelRatio || 1);
    if (next) slides.style.transform = next;
  };
  // Whenever reveal.js lays the slides out it sets the transform again; the correction follows at once, before anything is drawn.
  const writes = new MutationObserver(correct);
  writes.observe(slides, { attributes: true, attributeFilter: ["style"] });

  let frame = 0;
  const relayout = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => reveal.layout());
  };
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(relayout);
  sizes?.observe(root);
  document.addEventListener("fullscreenchange", relayout);

  // A display of another density (the window moved to one, or the system's scale was changed) does not always resize the page.
  let density = null;
  const onDensity = () => {
    relayout();
    watchDensity();
  };
  const watchDensity = () => {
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
