// KaTeX, in a part of its own (see Formula.tsx). It builds elements, not a
// text of HTML, and is told to trust nothing a formula asks for.

import katex from "katex";
import "katex/dist/katex.min.css";

/** Draws `tex` into `place`; false when it cannot be read. */
export function draw(tex: string, place: HTMLElement, display: boolean): boolean {
  try {
    katex.render(tex, place, { displayMode: display, trust: false, strict: "ignore", maxSize: 20, maxExpand: 500, throwOnError: true });
    return true;
  } catch {
    place.replaceChildren();
    return false;
  }
}
