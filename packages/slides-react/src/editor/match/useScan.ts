// Looks through the slides a few at a time, so that a long deck never holds up the page, and again when the deck changes: a slide that
// did not change is not looked at twice.

import type { Deck, Slide, Theme } from "@kasten-slides/wasm";
import { useEffect, useRef, useState } from "react";

import { type Find, scanSlide } from "./scan.ts";

/** How long the page may be kept busy in one go, in milliseconds. */
const SLICE_MS = 10;

export type Known = WeakMap<Slide, { theme: Theme; finds: Find[] }>;

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** What steps out on each of `slides`, by slide; null when `stopped` says that nobody waits for it any more. */
export async function scanSlides(theme: Theme, slides: readonly Slide[], known: Known, stopped: () => boolean): Promise<Map<string, Find[]> | null> {
  const found = new Map<string, Find[]>();
  let since = performance.now();
  for (const slide of slides) {
    if (performance.now() - since > SLICE_MS) {
      await pause();
      if (stopped()) return null;
      since = performance.now();
    }
    let seen = known.get(slide);
    if (seen?.theme !== theme) known.set(slide, (seen = { theme, finds: scanSlide(theme, slide) }));
    found.set(slide.id, seen.finds);
  }
  return found;
}

export interface Scanned {
  /** The deck and the slides that were looked through. */
  deck: Deck;
  slides: readonly Slide[];
  found: ReadonlyMap<string, readonly Find[]>;
}

/** What steps out in the deck, or on the slides of `only`; what was found last stays until the next look is done. Null before the first is. */
export function useScan(deck: Deck, only: ReadonlySet<string> | null): Scanned | null {
  const known = useRef<Known>(new WeakMap());
  const [scanned, setScanned] = useState<Scanned | null>(null);
  useEffect(() => {
    let left = false;
    const slides = only ? deck.slides.filter((slide) => only.has(slide.id)) : deck.slides;
    void scanSlides(deck.theme, slides, known.current, () => left).then((found) => {
      if (found && !left) setScanned({ deck, slides, found });
    });
    return () => {
      left = true;
    };
  }, [deck, only]);
  return scanned;
}
