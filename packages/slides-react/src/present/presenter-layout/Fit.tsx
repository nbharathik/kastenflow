// A slide that fills its panel: scaled as large as the panel's width and height allow at the deck's own proportions, and centred.
// The panel is a size container, so the frame's width is `min(100cqw, 100cqh * ratio)` (see layout.css); the slide then follows the frame.

import type { Deck } from "@kasten-slides/wasm";
import type { JSX, ReactNode } from "react";

import { ScaledSlide } from "../../render/index.ts";

export function Fit({ deck, strip, children }: { deck: Deck; strip?: boolean; children: ReactNode }): JSX.Element {
  return (
    <div className={strip ? "ks-pv-fit is-strip" : "ks-pv-fit"}>
      <ScaledSlide size={deck.size} className="ks-show-scroll-frame">
        {children}
      </ScaledSlide>
    </div>
  );
}
