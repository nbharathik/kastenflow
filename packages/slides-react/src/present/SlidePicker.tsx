// Ways to get around the deck from the presenter's view, and the picture the show has up large. They are fetched after the view is
// drawn, so they never hold up the slide and the notes:
// - the filmstrip: every slide in a row at the foot, the one on the screen marked and kept in view, the ones before it dimmed;
// - the overview: every slide in a grid (G), found by its number or by words on it, to pick one and go. The show has the same one;
// - a picture of the slide that the show has up large, shown large here too (a click puts it away in both windows).
// Thumbnails are drawn only when they come into view, so a long deck costs no more than a short one.

import type { Deck, Slide } from "@kasten-slides/wasm";
import { type JSX, type KeyboardEvent, useEffect, useId, useMemo, useRef, useState } from "react";

import { slideTitle } from "../editor/dialogs/slide-title.ts";
import { ScaledSlide, SlideView } from "../render/index.ts";
import type { ImageUrl } from "../render/index.ts";
import { SlideBoundary } from "../render/Boundary.tsx";
import { searchText, slidesFor, slidesOf } from "./find-slide.ts";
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

interface PickProps extends PickerProps {
  slide: Slide;
  /** Beside its number, for the grid. */
  title?: string;
  /** The one Enter goes to. */
  chosen?: boolean;
  id?: string;
  /** It comes before the one on the screen. */
  gone?: boolean;
}

function Pick({ deck, plan, imageUrl, slide, current, onGo, title, chosen, id, gone }: PickProps): JSX.Element {
  const number = plan.numbers.get(slide.id) ?? 0;
  const here = slide.id === current;
  return (
    <button
      type="button"
      id={id}
      className="ks-pv-pick"
      {...(chosen === undefined ? {} : { role: "option", "aria-selected": chosen, tabIndex: -1 })}
      aria-current={here ? "true" : undefined}
      aria-label={`Slide ${number}${title ? `, ${title}` : ""}${here ? ", on the screen" : ""}`}
      data-gone={gone || undefined}
      onClick={() => {
        const at = positionOf(plan, slide.id);
        if (at) onGo(at);
      }}
    >
      <Thumb deck={deck} plan={plan} slide={slide} imageUrl={imageUrl} />
      {title === undefined ? (
        <span className="ks-pv-pick-number">{number}</span>
      ) : (
        <span className="ks-pv-pick-title">
          <b>{number}</b> {title}
        </span>
      )}
    </button>
  );
}

export function Gallery(props: PickerProps): JSX.Element {
  const list = useRef<HTMLElement>(null);
  const slides = useMemo(() => slidesOf(props.plan), [props.plan]);
  const at = slides.findIndex((slide) => slide.id === props.current);
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: "nearest", inline: "center" });
  }, [props.current]);
  return (
    <nav ref={list} className="ks-pv-gallery" aria-label="Slides">
      {slides.map((slide, i) => (
        <Pick key={slide.id} {...props} slide={slide} gone={i < at} />
      ))}
    </nav>
  );
}

/** The keys that go from slide to slide in the grid, a clicker's with them; the others type in the field. */
const STEPS: Partial<Record<string, "next" | "back" | "down" | "up" | "first" | "last">> = {
  ArrowRight: "next",
  PageDown: "next",
  ArrowLeft: "back",
  PageUp: "back",
  ArrowDown: "down",
  ArrowUp: "up",
  Home: "first",
  End: "last",
};

/** Which of the slides in a grid a key goes to from the one at `at`: the ends, the ones beside it, or the nearest in the row below or above. */
function reached(picks: readonly HTMLElement[], at: number, step: "next" | "back" | "down" | "up" | "first" | "last"): number {
  const last = picks.length - 1;
  if (step === "first" || at < 0) return 0;
  if (step === "last") return last;
  if (step === "next") return Math.min(at + 1, last);
  if (step === "back") return Math.max(at - 1, 0);
  const rows = [...new Set(picks.map((pick) => pick.offsetTop))];
  const across = picks.filter((pick) => pick.offsetTop === rows[0]).length;
  if (step === "up") return at >= across ? at - across : at;
  // The last row may be shorter than the one above it.
  return Math.floor(at / across) < rows.length - 1 ? Math.min(at + across, last) : at;
}

/**
 * Every slide, to find one and go there. Its keys are its own, so the talk stands still while the presenter looks: what is typed finds a
 * slide by its number or by words on it, the arrows go from slide to slide, Enter goes to the one that is marked and Escape goes back.
 */
export function Overview(props: PickerProps & { onClose(): void }): JSX.Element {
  const { plan, current, onGo, onClose } = props;
  const grid = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState(current);
  const texts = useMemo(() => searchText(slidesOf(plan)), [plan]);
  const found = slidesFor(plan, texts, typed);
  const mark = found.some((slide) => slide.id === chosen) ? chosen : (found[0]?.id ?? null);
  const base = useId();
  useEffect(() => {
    field.current?.focus({ preventScroll: true });
    grid.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: "center" });
  }, []);
  const go = (position: Position): void => {
    onGo(position);
    onClose();
  };
  const keys = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key === "Enter" && event.target === field.current) {
      event.preventDefault();
      const at = mark === null ? null : positionOf(plan, mark);
      if (at) go(at);
      return;
    }
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const picks = [...(grid.current?.querySelectorAll<HTMLElement>(".ks-pv-pick") ?? [])];
    const next = reached(picks, found.findIndex((slide) => slide.id === mark), step);
    setChosen(found[next]?.id ?? null);
    picks[next]?.scrollIntoView?.({ block: "nearest" });
  };
  return (
    <div className="ks-pv-dark ks-pv-over" role="dialog" aria-modal="true" aria-label="All slides" onKeyDown={keys}>
      <div className="ks-pv-over-head">
        <input
          ref={field}
          type="text"
          className="ks-pv-find"
          role="combobox"
          aria-expanded="true"
          aria-controls={`${base}-list`}
          aria-activedescendant={mark === null ? undefined : `${base}-${mark}`}
          aria-label="Find a slide by its number or by words on it"
          placeholder="Find a slide by number or words"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
        <button type="button" className="ks-pv-button" onClick={onClose}>
          Close
          <kbd className="ks-pv-key">Esc</kbd>
        </button>
      </div>
      {found.length === 0 ? (
        <p className="ks-pv-none" role="status">
          No slide has “{typed.trim()}”.
        </p>
      ) : null}
      <div ref={grid} id={`${base}-list`} className="ks-pv-over-grid" role="listbox" aria-label="Slides">
        {found.map((slide) => (
          <Pick key={slide.id} {...props} slide={slide} onGo={go} title={slideTitle(slide)} chosen={slide.id === mark} id={`${base}-${slide.id}`} />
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
