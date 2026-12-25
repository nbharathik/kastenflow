import type { Deck } from "@kasten-slides/wasm";
import { type JSX, useEffect, useRef, useState } from "react";

import { SlideView } from "../../render/index.ts";
import type { ImageUrl } from "../../render/index.ts";
import { DOCK_WIDTH, PANEL_WIDTH, clampDockWidth, clampPanelWidth } from "../chrome/chrome.ts";
import { isNumber, readStored } from "../chrome/storage.ts";
import { FILMSTRIP_W } from "../filmstrip/model.ts";
import { FILMSTRIP_WIDTH_KEY, readNumber } from "../ui-prefs.ts";
import type { UiSnapshot } from "../ui-snapshot.ts";
import { useElementSize } from "../useElementSize.ts";
import { slideFit } from "../canvas/fit.ts";
import { lastFrame } from "./place.ts";
import "../canvas/canvas.css";
import "../shell.css";
import "./opening.css";

/** A wait shorter than this shows nothing. */
const LATE = 200;

/** Words for a wait that has become long enough to notice. */
export function OpeningWords(): JSX.Element {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), LATE);
    return () => clearTimeout(timer);
  }, []);
  return (
    <p className="ks-loading" role="status">
      {late ? "Opening the deck…" : ""}
    </p>
  );
}

export interface OpeningDeckProps {
  /** The deck as it is known so far: its file, or what a list of decks read of it. */
  deck: Deck;
  /** How the editor's window was left: the slide it opens on and what stands beside it. */
  ui?: Partial<UiSnapshot> | undefined;
  imageUrl?: ImageUrl | undefined;
  theme?: "light" | "dark" | undefined;
  className?: string;
}

/**
 * The slide a deck opens on, where the editor will draw it, while the editor and its engine load. It is a picture: nothing in it takes the
 * pointer or the keys. A deck that opens on its outline or its grid, or has no slide, has none.
 */
export function OpeningDeck({ deck, ui, imageUrl, theme, className = "" }: OpeningDeckProps): JSX.Element {
  const stage = useRef<HTMLDivElement>(null);
  const size = useElementSize(stage);
  const [frame] = useState(lastFrame);
  const slide = deck.slides.find((each) => each.id === ui?.slideId) ?? deck.slides[0];
  const classNames = `ks-editor ${className}`.trim();
  if (!slide || (ui?.view ?? "edit") !== "edit") {
    return (
      <div className={classNames} data-theme={theme}>
        <OpeningWords />
      </div>
    );
  }
  const { w, h } = deck.size;
  const zoom = slideFit(size, deck.size);
  const strip = ui?.filmstripOpen === false ? 0 : frame.left || (ui?.filmstripWidth ?? readNumber(FILMSTRIP_WIDTH_KEY, FILMSTRIP_W, 0, 1000));
  const beside = ui?.panel ? clampPanelWidth(readStored("panel-width", PANEL_WIDTH.start, isNumber)) : ui?.dock ? clampDockWidth(readStored("dock-width", DOCK_WIDTH.start, isNumber)) : 0;
  return (
    <div className={classNames} data-theme={theme}>
      <span className="ks-opening-words" role="status">
        Opening the deck…
      </span>
      <div className="ks-top ks-opening-top" style={{ height: frame.top }} />
      <div className="ks-body" aria-hidden="true" inert>
        {strip > 0 ? <div className="ks-opening-strip" style={{ width: strip }} /> : null}
        <div className="ks-center">
          <div ref={stage} className="ks-stage">
            <div className="ks-page-wrap">
              {size.w > 0 ? (
                <div className="ks-page" style={{ width: w * zoom, height: h * zoom }}>
                  <div className="ks-page-scale" style={{ width: w, height: h, transform: `scale(${zoom})` }}>
                    <SlideView deck={deck} slide={slide} number={deck.slides.indexOf(slide) + 1} count={deck.slides.length} mode="edit" {...(imageUrl ? { imageUrl } : {})} />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
          <div className="ks-opening-foot" style={{ height: frame.bottom }} />
        </div>
        {beside > 0 ? <div className="ks-opening-side" style={{ width: beside }} /> : null}
      </div>
    </div>
  );
}
