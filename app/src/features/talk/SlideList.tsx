import type { Deck, Slide } from "@kasten-slides/wasm";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { scrollMotion } from "../../lib/motion";
import { useNews } from "../../lib/use-kept";
import { NearWatch } from "./near";
import { lengthOf, type Shown } from "./plan";
import { SlideCard } from "./SlideCard";

interface ListProps {
  deck: Deck;
  slides: readonly Shown[];
  /** The key of the slide being written. */
  current: number | null;
  trial: { key: number; slide: Slide } | null;
  onGo(shown: Shown): void;
}

/** For this long after the person scrolled the slides, the list stays where they left it. */
const LEAVE_MS = 1500;
/** Room kept above and below the slide that is brought into view. */
const ROOM = 24;

/** How far to scroll a box so that all of `slide` shows; 0 when it does. */
function wayTo(box: HTMLElement, slide: HTMLElement): number {
  const seen = box.getBoundingClientRect();
  const at = slide.getBoundingClientRect();
  const above = at.top - seen.top - ROOM;
  const below = at.bottom - seen.bottom + ROOM;
  // One taller than the list shows its top.
  return above < 0 || at.height + 2 * ROOM > seen.height ? above : Math.max(0, below);
}

/**
 * The slides in one column. The one being written stays in view as the caret moves; the arrows go from slide to slide, and Enter or a
 * click goes to the words of one.
 */
export function SlideList({ deck, slides, current, trial, onGo }: ListProps) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const [watch] = useState(() => new NearWatch(() => box.current));
  /** The slide the keys are on, while the list has the focus. */
  const [active, setActive] = useState<number | null>(null);
  const scrolledAt = useRef(-LEAVE_MS);
  const news = useNews();
  const newest = useRef(onGo);
  newest.current = onGo;

  const bring = useCallback((key: number, behavior: ScrollBehavior) => {
    const list = box.current;
    const slide = list?.querySelector<HTMLElement>(`[data-key="${key}"]`);
    if (!list || !slide) return;
    // Also when it shows already: a scroll that is still on its way to another slide ends here.
    list.scrollTo({ top: list.scrollTop + wayTo(list, slide), behavior });
  }, []);

  // After the slides it is among are drawn: one that is new has its place by then.
  useEffect(() => {
    if (current === null || !news(current)) return;
    if (performance.now() - scrolledAt.current < LEAVE_MS) return;
    bring(current, scrollMotion());
  }, [current, news, bring]);

  // The slide a look is tried on, also when choosing one took some of the room.
  const tried = trial?.key ?? null;
  useEffect(() => {
    if (tried !== null) bring(tried, "auto");
  }, [tried, bring]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || slides.length === 0) return;
    const at = Math.max(0, slides.findIndex((one) => one.key === (active ?? current)));
    if (event.key === "Enter") {
      event.preventDefault();
      onGo(slides[at]!);
      return;
    }
    const to = { ArrowDown: at + 1, j: at + 1, ArrowUp: at - 1, k: at - 1, PageDown: at + 3, PageUp: at - 3, Home: 0, End: slides.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = slides[Math.min(slides.length - 1, Math.max(0, to))]!;
    setActive(next.key);
    bring(next.key, "auto");
  };
  const onCardGo = useCallback((shown: Shown) => newest.current(shown), []);
  const scrolled = () => {
    scrolledAt.current = performance.now();
  };
  const on = active ?? current;
  const place = slides.findIndex((one) => one.key === on);

  return (
    <div
      ref={box}
      role="listbox"
      aria-label="Slides"
      tabIndex={0}
      aria-activedescendant={place >= 0 ? `${id}-${slides[place]!.key}` : undefined}
      className="kasten-talk-list"
      onKeyDown={onKeyDown}
      onBlur={() => setActive(null)}
      onWheel={scrolled}
      onTouchMove={scrolled}
      onPointerDown={(event) => event.target === event.currentTarget && scrolled()}
    >
      {slides.map((shown, i) => (
        <SlideCard
          key={shown.key}
          id={`${id}-${shown.key}`}
          deck={deck}
          shown={shown}
          index={i}
          current={shown.key === current}
          active={shown.key === active}
          trial={trial?.key === shown.key ? trial.slide : null}
          watch={watch}
          onGo={onCardGo}
        />
      ))}
      <p className="kasten-talk-hint">{slides.length < 2 ? "Type ## and a space in the page to start a slide." : lengthOf(slides.map((one) => one.plan))}</p>
    </div>
  );
}
