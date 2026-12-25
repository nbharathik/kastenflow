// The slides that hold the words, each opening its deck there. They are asked
// for beside the notes, and stand under them: a slide comes after its deck.

import { useEffect, useRef, useState } from "react";

import type { SlidesFound, VaultClient } from "../../../../../lib/vault/types";
import { lineIcon } from "../../../../../ui/glyph";
import { useWorkspace } from "../../../store";
import type { PaletteRow } from "../types";

const SLIDES = 5;

/** What the vault found among the slides for `query`; the last answer stays until a newer one is there. */
export function useFoundSlides(client: VaultClient | null, query: string, asks: boolean): SlidesFound | null {
  const [found, setFound] = useState<SlidesFound | null>(null);
  const asked = useRef(0);
  useEffect(() => {
    const mine = ++asked.current;
    if (!client || !asks) return setFound(null);
    const show = (slides: SlidesFound | null) => {
      if (mine === asked.current) setFound(slides);
    };
    // Where slides cannot be looked for, the pages are still found.
    client.searchSlides({ query, limit: SLIDES }).then(show, () => show(null));
  }, [client, query, asks]);
  return found;
}

export function slideRows(found: SlidesFound | null | undefined): PaletteRow[] {
  return (found?.decks ?? [])
    .flatMap((deck) => deck.slides.map((slide) => ({ deck, slide })))
    .slice(0, SLIDES)
    .map(({ deck, slide }) => ({
      key: `slide:${deck.path}#${slide.id}`,
      icon: lineIcon("present"),
      label: slide.title || slide.snippet || `Slide ${slide.number}`,
      marks: slide.title ? slide.titleRanges : slide.ranges,
      detail: `slide ${slide.number} in ${deck.title}`,
      path: deck.path,
      run: (how) =>
        void import("../../../../slides/find/open-slide").then(
          (m) => m.openSlide(deck.path, slide.id, how),
          () => useWorkspace.getState().openPath(deck.path, how),
        ),
    }));
}
