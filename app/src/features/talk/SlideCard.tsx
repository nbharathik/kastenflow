import { ScaledSlide, SlideView } from "@kasten-slides/react";
import type { Deck, Slide } from "@kasten-slides/wasm";
import { memo, useRef } from "react";

import { fileUrl } from "../../lib/vault/file-url";
import { type NearWatch, useNear } from "./near";
import { nameOf, noteOf, type Shown } from "./plan";

const imageUrl = (path: string) => fileUrl(path) ?? undefined;

/** A slide as a picture, as wide as the box it is in. */
export const SlidePicture = memo(function SlidePicture({ deck, slide, number }: { deck: Deck; slide: Slide; number?: number }) {
  return (
    <ScaledSlide size={deck.size}>
      <SlideView deck={deck} slide={slide} number={number} mode="thumbnail" imageUrl={imageUrl} />
    </ScaledSlide>
  );
});

interface CardProps {
  id: string;
  deck: Deck;
  shown: Shown;
  index: number;
  /** The slide being written. */
  current: boolean;
  /** Where the keys are. */
  active: boolean;
  /** Another look being tried on it. */
  trial: Slide | null;
  watch: NearWatch;
  onGo(shown: Shown): void;
}

export const SlideCard = memo(function SlideCard({ id, deck, shown, index, current, active, trial, watch, onGo }: CardProps) {
  const box = useRef<HTMLDivElement>(null);
  const near = useNear(watch, box);
  const note = noteOf(shown.plan);
  return (
    <div
      ref={box}
      id={id}
      role="option"
      aria-selected={current}
      aria-label={nameOf(shown.plan, index)}
      className="kasten-talk-slide"
      data-key={shown.key}
      data-current={current || undefined}
      data-active={active || undefined}
      onClick={() => onGo(shown)}
    >
      <div className="kasten-talk-paper" style={{ aspectRatio: `${deck.size.w} / ${deck.size.h}` }} aria-hidden="true" inert>
        {near && <SlidePicture deck={deck} slide={trial ?? shown.slide} number={index + 1} />}
      </div>
      {note && (
        <span className="kasten-talk-note" aria-hidden="true">
          {note}
        </span>
      )}
    </div>
  );
});
