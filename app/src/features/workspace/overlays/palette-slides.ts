// Decks and slides in the palette: decks by their names, then the slides that hold the words.

import type { DeckInfo, SlidesFound, VaultClient } from "../../../lib/vault/types";
import { lineIcon } from "../../../ui/glyph";
import { useWorkspace } from "../store";
import { score } from "./match";
import type { Row } from "./palette-rows";

const DECKS = 4;
const SLIDES = 5;

/** Decks whose titles match `q`, best first. */
export function deckRows(decks: readonly DeckInfo[], q: string, projectName: (project: string) => string): Row[] {
  if (!q) return [];
  return decks
    .map((deck) => ({ deck, s: score(deck.title, q) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s || b.deck.modified - a.deck.modified)
    .slice(0, DECKS)
    .map(({ deck }) => ({
      key: `deck:${deck.path}`,
      icon: lineIcon("present"),
      label: deck.title,
      detail: deck.project ? `Deck · ${projectName(deck.project)}` : "Deck",
      run: (how) => useWorkspace.getState().openPath(deck.path, how),
    }));
}

/** The slides found, each opening its deck there. */
export function slideRows(found: SlidesFound | null): Row[] {
  return (found?.decks ?? [])
    .flatMap((deck) => deck.slides.map((slide) => ({ deck, slide })))
    .slice(0, SLIDES)
    .map(({ deck, slide }) => ({
      key: `slide:${deck.path}#${slide.id}`,
      icon: lineIcon("present"),
      label: slide.title || slide.snippet || `Slide ${slide.number}`,
      detail: `slide ${slide.number} in ${deck.title}`,
      run: (how) =>
        void import("../../slides/find/open-slide").then(
          (m) => m.openSlide(deck.path, slide.id, how),
          () => useWorkspace.getState().openPath(deck.path, how),
        ),
    }));
}

/** The slides for the palette's words; none where they cannot be looked for, which never keeps the pages waiting. */
export const slidesFor = (client: VaultClient, q: string): Promise<SlidesFound | null> => (q.startsWith("#") ? Promise.resolve(null) : client.searchSlides({ query: q, limit: SLIDES }).catch(() => null));
