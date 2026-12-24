// Ways to get around the deck from the presenter's view, and the picture the show has up large. They are fetched after the view is
// drawn, so they never hold up the slide and the notes:
// - the gallery: every slide in a column at the side, the one on the screen marked and kept in view;
// - the overview: every slide in a grid over the view (G), to pick one and go;
// - a picture of the slide that the show has up large, shown large here too (a click puts it away in both windows).
// Thumbnails are drawn only when they come into view, so a long deck costs no more than a short one.

import type { Deck, Slide } from "@kasten-slides/wasm";
import { type JSX, useEffect, useRef, useState } from "react";

import { ScaledSlide, SlideView } from "../render/index.ts";
import type { ImageUrl } from "../render/index.ts";
import { SlideBoundary } from "../render/Boundary.tsx";
import type { pictureHandlers } from "./mirror.ts";
import { type Plan, type Position, positionOf } from "./plan.ts";
import "./slide-picker.css";

interface PickerProps {
  deck: Deck;
  plan: Plan;
  imageUrl: ImageUrl;
  /** The slide on the audience's screen. */
  current: string | null;
  onGo(position: Position): void;
}

/** The deck's slides in the order they are shown, backup slides after their main one. */
function slidesOf(plan: Plan): Slide[] {
  return plan.columns.flatMap((column) => column.slides);
}

/** A slide's picture at the width of its place, drawn once it is near the view. */
function Thumb({ deck, plan, slide, imageUrl }: { deck: Deck; plan: Plan; slide: Slide; imageUrl: ImageUrl }): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const el = box.current;
    if (seen || !el) return;
    const watch = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setSeen(true);
        watch.disconnect();
      }
    }, { rootMargin: "200px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, [seen]);
  return (
    <div ref={box} className="ks-pv-thumb" style={{ aspectRatio: `${deck.size.w} / ${deck.size.h}` }}>
      {seen ? (
        <ScaledSlide size={deck.size}>
          <SlideBoundary size={deck.size} on={[slide]}>
            <SlideView deck={deck} slide={slide} number={plan.numbers.get(slide.id) ?? 0} count={plan.count} mode="thumbnail" imageUrl={imageUrl} />
          </SlideBoundary>
        </ScaledSlide>
      ) : null}
    </div>
  );
}

function Pick({ deck, plan, imageUrl, slide, current, onGo }: PickerProps & { slide: Slide }): JSX.Element {
  const number = plan.numbers.get(slide.id) ?? 0;
  const here = slide.id === current;
  return (
    <button
      type="button"
      className="ks-pv-pick"
      aria-current={here ? "true" : undefined}
      aria-label={`Slide ${number}${here ? ", on the screen" : ""}`}
      onClick={() => {
        const at = positionOf(plan, slide.id);
        if (at) onGo(at);
      }}
    >
      <Thumb deck={deck} plan={plan} slide={slide} imageUrl={imageUrl} />
      <span className="ks-pv-pick-number">{number}</span>
    </button>
  );
}

export function Gallery(props: PickerProps): JSX.Element {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [props.current]);
  return (
    <aside ref={list} className="ks-pv-gallery" aria-label="Slides">
      {slidesOf(props.plan).map((slide) => (
        <Pick key={slide.id} {...props} slide={slide} />
      ))}
    </aside>
  );
}

export function Overview(props: PickerProps & { onClose(): void }): JSX.Element {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const here = grid.current?.querySelector<HTMLElement>('[aria-current="true"]');
    here?.scrollIntoView?.({ block: "center" });
    here?.focus({ preventScroll: true });
  }, []);
  const go = (position: Position) => {
    props.onGo(position);
    props.onClose();
  };
  return (
    <div className="ks-pv-overview" role="dialog" aria-label="All slides">
      <div className="ks-pv-overview-head">
        <h2 className="ks-pv-heading">All slides</h2>
        <button type="button" className="ks-pv-button is-small" onClick={props.onClose}>
          Close
        </button>
      </div>
      <div ref={grid} className="ks-pv-overview-grid">
        {slidesOf(props.plan).map((slide) => (
          <Pick key={slide.id} {...props} slide={slide} onGo={go} />
        ))}
      </div>
    </div>
  );
}

/** The picture the show has up large, over the current slide's panel. */
export function Zoomed({ src, alt, onClose, pointing }: { src: string; alt: string; onClose(): void; pointing?: ReturnType<typeof pictureHandlers> }): JSX.Element {
  return (
    <button type="button" className="ks-pv-zoomed" aria-label="Put the picture away" onClick={onClose} {...pointing}>
      <img src={src} alt={alt} />
    </button>
  );
}
