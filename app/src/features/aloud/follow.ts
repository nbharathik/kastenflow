// Keeps the sentence being read in view, unless the person scrolled away from
// it: when the one before had left the view, the page stays where they put it.

import type { EditorView } from "@milkdown/kit/prose/view";

import { motionMs } from "../../lib/motion";
import { scrollerOf } from "../../ui/pointer-drag";
import { placeNow } from "./mark";

export interface Lines {
  top: number;
  bottom: number;
}

/** Room kept free above a sentence, and below it, where the reading bar stands. */
const ABOVE = 48;
const BELOW = 112;

/** Whether some of `what` can be seen in `view`. */
export const inSight = (what: Lines, view: Lines): boolean => what.bottom > view.top && what.top < view.bottom;

/** How far to scroll so that `what` is well in `view`: not at all when it is, else until it stands a third of the way down. */
export function scrollFor(what: Lines, view: Lines): number {
  if (what.top >= view.top + ABOVE && what.bottom <= view.bottom - BELOW) return 0;
  return Math.round(what.top - (view.top + (view.bottom - view.top) / 3));
}

function linesOf(view: EditorView, at: number): Lines | null {
  const place = placeNow(view, at);
  if (!place) return null;
  try {
    const block = place.block ? view.nodeDOM(place.from) : null;
    if (block instanceof HTMLElement) {
      const box = block.getBoundingClientRect();
      return box.height > 0 ? { top: box.top, bottom: box.bottom } : null;
    }
    const lines = { top: view.coordsAtPos(place.from, 1).top, bottom: view.coordsAtPos(place.to, -1).bottom };
    return lines.bottom > lines.top ? lines : null;
  } catch {
    // Folded away, or not drawn yet: there is nothing to scroll to.
    return null;
  }
}

/** Brings sentence `at` into view. `before` is the one read until now: when that is out of sight the person scrolled away. */
export function follow(view: EditorView, at: number, before: number | null): void {
  const scroller = scrollerOf(view.dom);
  const lines = linesOf(view, at);
  if (!scroller || !lines) return;
  const box = scroller.getBoundingClientRect();
  const was = before === null ? null : linesOf(view, before);
  if (was && !inSight(was, box)) return;
  const by = scrollFor(lines, box);
  if (by !== 0) scroller.scrollBy({ top: by, behavior: motionMs(1) > 0 ? "smooth" : "auto" });
}
