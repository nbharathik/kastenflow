// Ways to get around the deck from the presenter's view, and the picture the show has up large. They are fetched after the view is
// drawn, so they never hold up the slide and the notes:
// - the gallery: every slide in a column at the side, the one on the screen marked and kept in view;
// - the overview: every slide in a grid over the view (G), to pick one and go;
// - a picture of the slide that the show has up large, shown large here too (a click puts it away in both windows).
// Thumbnails are drawn only when they come into view, so a long deck costs no more than a short one.

import type { Deck, Slide } from "@kasten-slides/wasm";
import { type JSX, type RefObject, useEffect, useRef, useState } from "react";

import { ScaledSlide, SlideView } from "../render/index.ts";
import type { ImageUrl } from "../render/index.ts";
import { SlideBoundary } from "../render/Boundary.tsx";
import type { pictureHandlers } from "./mirror.ts";
import { type Plan, type Position, positionOf } from "./plan.ts";
import { type MoveAction, actionOf, isMove } from "./runtime/keys.js";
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

/** Which of the slides in a grid a key goes to from the one at `at`: the ends, the ones beside it, or the nearest in the row below or above. */
function reached(picks: readonly HTMLElement[], at: number, action: MoveAction): number {
  const last = picks.length - 1;
  if (action === "first" || at < 0) return 0;
  if (action === "last") return last;
  if (action === "next") return Math.min(at + 1, last);
  if (action === "back") return Math.max(at - 1, 0);
  const rows = [...new Set(picks.map((pick) => pick.offsetTop))];
  const across = picks.filter((pick) => pick.offsetTop === rows[0]).length;
  if (action === "up") return at >= across ? at - across : at;
  // The last row may be shorter than the one above it.
  return Math.floor(at / across) < rows.length - 1 ? Math.min(at + across, last) : at;
}

/**
 * The keys of the open grid. They move the choice in it and never the talk, so the audience sees nothing of the search: the arrows (and
 * what a clicker types) go from slide to slide, and Space, like Enter, picks the one that has the focus. Heard before the talk's own keys.
 */
function useGridKeys(grid: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const keys = (event: KeyboardEvent): void => {
      const action = event.ctrlKey || event.metaKey ? null : actionOf(event);
      if (!isMove(action)) return;
      event.stopPropagation();
      const picks = [...(grid.current?.querySelectorAll<HTMLElement>(".ks-pv-pick") ?? [])];
      const at = picks.indexOf(document.activeElement as HTMLElement);
      // The space bar presses the button that has the focus, as the browser does it.
      if (event.key === " " && document.activeElement instanceof HTMLButtonElement) return;
      event.preventDefault();
      const next = picks[reached(picks, at, action)];
      next?.focus({ preventScroll: true });
      next?.scrollIntoView?.({ block: "nearest" });
    };
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  }, [grid]);
}

export function Overview(props: PickerProps & { onClose(): void }): JSX.Element {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const here = grid.current?.querySelector<HTMLElement>('[aria-current="true"]');
    here?.scrollIntoView?.({ block: "center" });
    here?.focus({ preventScroll: true });
  }, []);
  useGridKeys(grid);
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
