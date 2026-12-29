import type { Deck, Slide } from "@kasten-slides/wasm";
import { type JSX, memo, useDeferredValue, useEffect, useRef, useState } from "react";

import type { ImageUrl } from "../../render/index.ts";
import { SlideThumb, useThumbDeck } from "../filmstrip/SlideThumb.tsx";
import { thumbHeight } from "../filmstrip/model.ts";
import { useElementSize } from "../useElementSize.ts";
import "./deck-preview.css";

const GAP = 8;
/** The least width of a slide in the preview, and the width of its column before it is measured. */
const LEAST = 132;
const USUAL = 300;

/** Whether an element is in the window, or nearly; always so where the page cannot tell. */
function useNear(): [(node: HTMLElement | null) => void, boolean] {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (!node || typeof IntersectionObserver === "undefined") return;
    const watcher = new IntersectionObserver((entries) => setNear(entries.at(-1)?.isIntersecting ?? false), { rootMargin: "160px" });
    watcher.observe(node);
    return () => watcher.disconnect();
  }, [node]);
  return [setNode, near];
}

interface TileProps {
  deck: Deck;
  slide: Slide;
  number: number;
  count: number;
  width: number;
  imageUrl: ImageUrl;
}

/** One slide, drawn only while it is near the window: in a long deck a change then costs the few that can be seen. */
const Tile = memo(function Tile({ deck, slide, number, count, width, imageUrl }: TileProps): JSX.Element {
  const [place, near] = useNear();
  return (
    <span ref={place} className="ks-dp-tile" style={{ width, height: thumbHeight(deck.size, width) }}>
      {near ? <SlideThumb deck={deck} slide={slide} number={number} count={count} width={width} imageUrl={imageUrl} /> : null}
    </span>
  );
});

export interface DeckPreviewProps {
  deck: Deck;
  /** The same deck as it is now, drawn before each slide: the preview is then rows of before and after. */
  before?: Deck | undefined;
  /** What the whole says to a person who cannot see it. */
  label: string;
  imageUrl: ImageUrl;
}

/**
 * Every slide of a deck, small, as the deck looks at this moment. It follows a change a moment after the control that made it, so that a
 * colour being tried in a long deck never makes the control wait.
 */
export function DeckPreview({ deck, before, label, imageUrl }: DeckPreviewProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const { w } = useElementSize(box);
  const shown = useDeferredValue(deck);
  const look = useThumbDeck(shown);
  const room = w || USUAL;
  const columns = before ? 2 : Math.max(1, Math.floor((room + GAP) / (LEAST + GAP)));
  const width = Math.floor((room - GAP * (columns - 1)) / columns);
  const count = shown.slides.length;
  return (
    <div className="ks-dp" role="group" aria-label={label} tabIndex={0}>
      {before ? (
        <div className="ks-dp-heads" style={{ gridTemplateColumns: `repeat(2, ${width}px)` }}>
          <span>Before</span>
          <span>After</span>
        </div>
      ) : null}
      <div ref={box} className="ks-dp-grid" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${columns}, ${width}px)` }}>
        {shown.slides.flatMap((slide, i) => {
          const was = before?.slides[i];
          const tile = <Tile key={slide.id} deck={look} slide={slide} number={i + 1} count={count} width={width} imageUrl={imageUrl} />;
          return before && was ? [<Tile key={`was-${was.id}`} deck={before} slide={was} number={i + 1} count={count} width={width} imageUrl={imageUrl} />, tile] : [tile];
        })}
      </div>
    </div>
  );
}
