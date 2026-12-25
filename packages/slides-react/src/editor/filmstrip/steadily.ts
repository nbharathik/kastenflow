// Drawing the slides of a list a few at a time. A slide full of code or charts takes a good part of a frame to draw, and a deck that
// opens or a list that jumps has a dozen to draw at once: that would hold up the slide, the keys and the scrolling.

import { startTransition, useEffect, useState } from "react";

/** How many new slides are drawn in one go. One new slide (just added, or moved here) is always among them, so it never blinks. */
const AT_ONCE = 2;

const NONE: ReadonlySet<string> = new Set();

/**
 * Which of `wanted` to draw now: all that are drawn already and the next few, in the order given, until all of them are. Between two goes
 * the page can paint and answer.
 */
export function useSteadily(wanted: readonly string[]): ReadonlySet<string> {
  const [drawn, setDrawn] = useState(NONE);
  const now = new Set(wanted.filter((id) => drawn.has(id)));
  const old = now.size;
  for (const id of wanted) {
    if (now.size >= old + AT_ONCE) break;
    now.add(id);
  }
  const settled = now.size === drawn.size && old === drawn.size;
  useEffect(() => {
    if (!settled) startTransition(() => setDrawn(now));
  });
  return now;
}
