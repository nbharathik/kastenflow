// One slide of a deck drawn small, at the width of the space it is given and in the deck's own shape. The
// Slides view's DeckThumb does this for a deck's first slide; the review needs any slide, with its own number
// (a slide number on the slide shows it).

import { ScaledSlide, SlideBoundary, SlideView } from "@kasten-slides/react";
import type { Deck, Slide } from "@kasten-slides/wasm";
import { memo } from "react";

import { fileUrl } from "../../../lib/vault/file-url";

const imageUrl = (path: string) => fileUrl(path) ?? undefined;

interface Props {
  deck: Deck;
  slide: Slide;
  /** The slide's place in its deck, from 1. */
  number: number;
  /** What a screen reader is told the picture is. */
  label: string;
}

export const SlideThumb = memo(function SlideThumb({ deck, slide, number, label }: Props) {
  return (
    <div role="img" aria-label={label}>
      <ScaledSlide size={deck.size} className="w-full bg-canvas">
        <SlideBoundary size={deck.size} on={[slide]}>
          <SlideView deck={deck} slide={slide} number={number} count={deck.slides.length} mode="thumbnail" imageUrl={imageUrl} />
        </SlideBoundary>
      </ScaledSlide>
    </div>
  );
});
