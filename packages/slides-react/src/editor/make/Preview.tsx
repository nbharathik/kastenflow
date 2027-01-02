import type { Deck, Slide } from "@kasten-slides/wasm";
import { type JSX, useRef } from "react";

import { type ImageUrl, SlideView } from "../../render/index.ts";
import type { Box } from "../session/types.ts";
import { useElementSize } from "../useElementSize.ts";

/** How much of the slide round it is drawn with it, in slide units. */
const ROUND = 24;
/** It is never drawn larger than this, so that its letters look as they will. */
const LARGEST = 1.25;

interface Props {
  deck: Deck;
  slide: Slide;
  /** The part of the slide that is shown: where what is being made stands. */
  box: Box;
  /** What is shown, for assistive technology. */
  label: string;
  imageUrl: ImageUrl;
}

/** What is being made, as it will look on the slide: its part of the slide, as large as there is room for. */
export function Preview({ deck, slide, box, label, imageUrl }: Props): JSX.Element {
  const frame = useRef<HTMLDivElement>(null);
  const room = useElementSize(frame);
  const left = Math.max(0, box.x - ROUND);
  const top = Math.max(0, box.y - ROUND);
  const part = { w: Math.min(deck.size.w, box.x + box.w + ROUND) - left, h: Math.min(deck.size.h, box.y + box.h + ROUND) - top };
  const scale = room.w > 0 && part.w > 0 && part.h > 0 ? Math.min(room.w / part.w, room.h / part.h, LARGEST) : 1;
  return (
    <div ref={frame} className="ks-mk-view" role="img" aria-label={label}>
      <div className="ks-mk-part" style={{ width: part.w * scale, height: part.h * scale }}>
        <SlideView deck={deck} slide={slide} mode="thumbnail" imageUrl={imageUrl} style={{ position: "absolute", left: -left * scale, top: -top * scale, transform: `scale(${scale})`, transformOrigin: "0 0" }} />
      </div>
    </div>
  );
}
