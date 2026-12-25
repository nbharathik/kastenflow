// Opening a deck at a slide: the one a card or the panel beside shows. The slide becomes the one the deck was left at, which is what an
// editor that opens goes to; one that is open already is taken there.

import type { OpenHow } from "../../workspace/store";
import { deckUi, keepDeckUi, showSlideIn } from "../deck-ui";
import { continueDeck } from "../return-to-slides";

export interface SlideSpot {
  /** The slide's id, and which one it is, from 0. */
  slide: string;
  at: number;
}

/** Makes `slide` the one the deck goes on at. */
export function turnTo(path: string, { slide, at }: SlideSpot): void {
  const before = deckUi(path);
  keepDeckUi(
    path,
    before
      ? { ...before, slideId: slide, slideSelection: [slide], selection: [] }
      : { panel: null, dock: null, view: "edit", slideId: slide, slideSelection: [slide], selection: [], filmstripOpen: true, filmstripWidth: null, filmstripScroll: 0 },
    at,
  );
  showSlideIn(path, slide);
}

export function openDeckAt(path: string, spot: SlideSpot | null, how: OpenHow = "here"): void {
  if (spot) turnTo(path, spot);
  continueDeck(path, how);
}
