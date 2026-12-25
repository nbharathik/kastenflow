// The picture of a storyboard's slide. It is drawn only while its row is in view or near it, and keeps its room, so nothing moves.

import { ScaledSlide, SlideBoundary, SlideView } from "@kasten-slides/react";
import type { Deck, Slide, StoryEntry } from "@kasten-slides/wasm";
import { type RefObject, memo, useDeferredValue, useEffect, useRef, useState } from "react";

import { fileUrl } from "../../../../lib/vault/file-url";
import type { Pictures } from "./pictures";

const imageUrl = (path: string) => fileUrl(path) ?? undefined;

/** The scrolling list the pictures are in. */
export const SCROLLS = "data-sb-scrolls";
/** How far outside the list a picture still counts as near it: about two rows. */
const NEAR = "500px 0px";

/** True while the element is in its scrolling list or near it. Where the window cannot tell, everything is. */
function useNear(target: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const element = target.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    // Measured against the list itself: a margin round the window does not reach past the edge of a list that scrolls in it.
    const watcher = new IntersectionObserver((entries) => setNear(entries.at(-1)?.isIntersecting ?? false), { root: element.closest(`[${SCROLLS}]`), rootMargin: NEAR });
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [target]);
  return near;
}

interface SlidePictureProps {
  pictures: Pictures | null;
  entry: StoryEntry;
  /** The slide's place in the deck, from 1, and how many there are. */
  number: number;
  count: number;
}

export const SlidePicture = memo(function SlidePicture({ pictures, entry, number, count }: SlidePictureProps) {
  const frame = useRef<HTMLSpanElement>(null);
  const near = useNear(frame);
  // The words go first: the picture follows them as soon as the window has time.
  const shown = useDeferredValue(entry);
  const slide = near && pictures ? pictures.slide(shown) : null;
  // While another template is got ready, the slide stays as it was.
  const last = useRef<{ deck: Deck; slide: Slide } | null>(null);
  if (pictures) last.current = slide && { deck: pictures.deck, slide };
  const drawn = near ? last.current : null;
  const size = (pictures?.deck ?? last.current?.deck)?.size ?? { w: 960, h: 540 };
  return (
    <span ref={frame} className="sb-frame" style={{ aspectRatio: `${size.w} / ${size.h}` }} aria-hidden="true">
      {drawn && (
        <ScaledSlide size={size} className="w-full">
          <SlideBoundary size={size} on={[drawn.slide]}>
            <SlideView deck={drawn.deck} slide={drawn.slide} number={number} count={count} mode="thumbnail" imageUrl={imageUrl} />
          </SlideBoundary>
        </ScaledSlide>
      )}
    </span>
  );
});
