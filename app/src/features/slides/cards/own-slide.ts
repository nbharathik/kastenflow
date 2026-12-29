import type { Deck } from "@kasten-slides/wasm";

import { useWorkspace } from "../../workspace/store";
import { type LeftAt, leftAt } from "../deck-ui";

/** The slide a deck goes on at: where it was left, the nearest one when that slide is gone, and the title slide of a deck not opened yet. */
export function ownSlide(deck: Pick<Deck, "slides">, left: LeftAt | undefined): number {
  if (!left) return 0;
  const found = deck.slides.findIndex((slide) => slide.id === left.slide);
  return found >= 0 ? found : Math.max(0, Math.min(left.at, deck.slides.length - 1));
}

/** Where the deck was left. It is looked at again when the tabs change, which is when a person comes back from it. */
export const useLeftAt = (path: string): LeftAt | undefined => useWorkspace(() => leftAt(path));
