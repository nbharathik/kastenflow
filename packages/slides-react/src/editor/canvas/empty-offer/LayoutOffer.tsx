import type { Deck, Layout } from "@kasten-slides/wasm";
import { type JSX, type KeyboardEvent, useCallback, useMemo, useRef, useState } from "react";

import { LayoutThumb } from "../../layouts/LayoutThumb.tsx";
import type { EditorSession } from "../../session/session.ts";
import { readyToWrite } from "../ready.ts";
import { useOffersLayouts } from "./pref.ts";
import "./offer.css";

/** The layouts offered, by what a talk needs first; a theme that lacks one offers the next. */
const WANTED = ["title-body", "title", "two-columns", "two-column", "title-image", "section", "image-left", "comparison", "quote", "title-only"];
const COUNT = 5;
const GAP = 12;
/** A picture is no larger than this, and below the least the slide is too small on the screen to offer any. */
const WIDEST = 112;
const LEAST = 56;

export function offeredLayouts(deck: Deck): Layout[] {
  const { layouts } = deck.theme;
  return WANTED.flatMap((name) => layouts.find((layout) => layout.name === name && layout.placeholders.length > 0) ?? []).slice(0, COUNT);
}

/** Gives the keys to the layouts offered on the empty slide in `stage`. Answers whether there are any. */
export function focusOffer(stage: HTMLElement | null): boolean {
  const first = stage?.querySelector<HTMLElement>(".ks-offer button[tabindex='0']");
  first?.focus({ preventScroll: true });
  return first != null;
}

/**
 * A few layouts, small and quiet under the middle of an empty slide. It is drawn over the slide and never in it, so no thumbnail, show or
 * export has it, and it goes as soon as the slide holds anything. One click puts the slide on the layout, ready to type its first words.
 */
export function LayoutOffer({ session, width }: { session: EditorSession; /** How wide the slide is on the screen. */ width: number }): JSX.Element | null {
  const wanted = useOffersLayouts();
  const { deck, slideId } = session.state;
  const layouts = useMemo(() => offeredLayouts(deck), [deck.theme]);
  const imageUrl = useCallback((path: string) => session.host.imageUrl(path), [session]);
  const row = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const each = Math.min(WIDEST, Math.floor((width * 0.86 - GAP * (COUNT - 1)) / COUNT));
  if (!wanted || layouts.length < 2 || each < LEAST) return null;

  const stage = () => row.current?.closest<HTMLElement>(".ks-stage");
  const choose = (layout: Layout): void => {
    const back = stage();
    session.slides.setLayout(layout.name, slideId);
    readyToWrite(session);
    back?.focus({ preventScroll: true });
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (step !== undefined) {
      const next = (at + step + layouts.length) % layouts.length;
      setAt(next);
      row.current?.querySelectorAll<HTMLElement>("button")[next]?.focus({ preventScroll: true });
    } else if (event.key === "Escape" || event.key === "Tab") stage()?.focus({ preventScroll: true });
    // Enter and Space press the button; the slide must not take them for its own.
    else if (event.key === "Enter" || event.key === " ") return event.stopPropagation();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div ref={row} className="ks-offer" role="toolbar" aria-label="Start from a layout" data-selbar="" style={{ gap: GAP }} onKeyDown={onKeyDown}>
      {layouts.map((layout, i) => (
        <button key={layout.name} type="button" className="ks-offer-item" tabIndex={i === at ? 0 : -1} style={{ width: each }} onFocus={() => setAt(i)} onClick={() => choose(layout)}>
          <LayoutThumb deck={deck} layout={layout} width={each} imageUrl={imageUrl} />
          <span className="ks-offer-name">{layout.label}</span>
        </button>
      ))}
    </div>
  );
}
