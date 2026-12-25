import type { Deck, Slide, TalkMaker, TalkSlide } from "@kasten-slides/wasm";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";

import { Popup } from "../pages/page/Popup";
import { sizesIn } from "./pictures";
import { SlidePicture } from "./SlideCard";

interface LooksProps {
  maker: TalkMaker;
  deck: Deck;
  plan: TalkSlide;
  anchor: RefObject<HTMLElement | null>;
  /** Shows the slide this way, in its place in the list, for as long as it is being chosen. */
  onTry(slide: Slide | null): void;
  /** Keeps a look; null is the one the words choose by themselves. */
  onKeep(look: string | null): void;
  onClose(): void;
}

const ACROSS = 3;

/** Other looks for the same words, as small pictures: the arrows try them, Enter keeps one and Escape leaves the slide as it was. */
export function LooksPopup({ maker, deck, plan, anchor, onTry, onKeep, onClose }: LooksProps) {
  const looks = useMemo(() => maker.looks(plan, sizesIn([plan])), [maker, plan]);
  const [at, setAt] = useState(() => Math.max(0, looks.findIndex((one) => one.look === (plan.look ?? ""))));
  const list = useRef<HTMLDivElement>(null);
  const on = Math.min(at, looks.length - 1);

  // What is tried shows in the list at once, and is given back however the popup goes.
  const trying = useRef(onTry);
  trying.current = onTry;
  useEffect(() => {
    trying.current(looks[on]?.slide ?? null);
  }, [looks, on]);
  useEffect(() => () => trying.current(null), []);

  const pick = (to: number) => {
    const next = Math.min(looks.length - 1, Math.max(0, to));
    setAt(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };
  const keep = (index: number) => {
    const one = looks[index];
    if (one) onKeep(one.look || null);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      keep(on);
      return;
    }
    const to = { ArrowRight: on + 1, ArrowLeft: on - 1, ArrowDown: on + ACROSS, ArrowUp: on - ACROSS, Home: 0, End: looks.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    pick(to);
  };

  return (
    <Popup label="Another look" className="kasten-talk-looks" anchor={anchor} onClose={onClose}>
      {looks.length < 2 ? (
        <p className="kasten-talk-looks-none" tabIndex={0}>
          These words have one look. A list, a table or a picture has more.
        </p>
      ) : (
        <div ref={list} role="listbox" aria-label="Looks for this slide" aria-activedescendant={`talk-look-${on}`} tabIndex={0} className="kasten-talk-looks-grid" onKeyDown={onKeyDown}>
          {looks.map((one, i) => (
            <div
              key={one.look}
              id={`talk-look-${i}`}
              role="option"
              aria-selected={i === on}
              aria-label={one.hint ? `${one.label}, ${one.hint}` : one.label}
              title={one.hint || undefined}
              className="kasten-talk-look"
              onPointerMove={() => i !== on && setAt(i)}
              onClick={() => keep(i)}
            >
              <span className="kasten-talk-look-paper" aria-hidden="true" inert>
                <SlidePicture deck={deck} slide={one.slide} />
              </span>
              <span className="kasten-talk-look-name">{one.label}</span>
            </div>
          ))}
        </div>
      )}
    </Popup>
  );
}
