import { type JSX, type MouseEvent, memo, startTransition, useEffect, useState } from "react";

import { Boundary } from "../../render/Boundary.tsx";
import type { ImageUrl } from "../../render/index.ts";
import { SlideThumb } from "../filmstrip/SlideThumb.tsx";
import { Icon } from "../ui/Icon.tsx";
import type { FoundSlide } from "./find.ts";
import { THUMB } from "./rows.ts";

interface PictureProps {
  found: FoundSlide;
  /** The room it has; the slide is drawn as large as fits, whatever its shape. */
  room: { w: number; h: number };
  imageUrl: ImageUrl;
}

/** A slide drawn in its own deck's look. One that cannot be drawn leaves its place empty. */
export function Picture({ found, room, imageUrl }: PictureProps): JSX.Element {
  const { deck } = found.deck;
  const width = Math.min(room.w, (room.h * deck.size.w) / deck.size.h);
  return (
    <Boundary fallback={() => null} on={[found.slide]}>
      <SlideThumb deck={deck} slide={found.slide} number={found.number} count={deck.slides.length} width={width} imageUrl={imageUrl} />
    </Boundary>
  );
}

interface CardProps {
  id: string;
  found: FoundSlide;
  /** What is said under the picture. */
  caption: string;
  usedIn: string;
  picked: boolean;
  active: boolean;
  imageUrl: ImageUrl;
  onPress(found: FoundSlide, event: MouseEvent): void;
}

/** One slide of the results: its picture, a line that names it and, quietly, the decks that have it already. */
export const SlideCard = memo(function SlideCard({ id, found, caption, usedIn, picked, active, imageUrl, onPress }: CardProps): JSX.Element {
  // The pictures come in one after the other, each when the window has time for it: a page of them at once would hold up typing.
  const [drawn, setDrawn] = useState(false);
  useEffect(() => startTransition(() => setDrawn(true)), []);
  const where = `slide ${found.number} of ${found.deck.info.title}`;
  return (
    <div
      id={id}
      role="option"
      aria-selected={picked}
      aria-label={[found.title, found.archived ? `archived ${where}` : where, usedIn].filter(Boolean).join(", ")}
      className={`ks-rs-card${picked ? " is-picked" : ""}${active ? " is-active" : ""}`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={(event) => onPress(found, event)}
    >
      <span className="ks-rs-picture">
        {drawn ? <Picture found={found} room={THUMB} imageUrl={imageUrl} /> : null}
        {picked ? (
          <span className="ks-rs-tick">
            <Icon name="check" size={12} />
          </span>
        ) : null}
      </span>
      <span className="ks-rs-caption">{caption}</span>
      {usedIn || found.archived ? <span className="ks-rs-fact">{[found.archived ? "Archived" : "", usedIn].filter(Boolean).join(", ")}</span> : null}
    </div>
  );
});
