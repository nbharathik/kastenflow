import type { Deck } from "@kasten-slides/wasm";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import type { DeckInfo } from "../../../lib/vault/types";
import { IconButton } from "../../../ui/Button";
import type { ListKeys } from "../../../ui/useListKeys";
import { howFrom } from "../../workspace/store";
import { DeckThumb } from "../DeckThumb";
import { useDeckPreview } from "../previews";
import { ShowActions } from "./CardActions";
import { presentDeckAt, rehearseDeck } from "./deck-show";
import { closeLeaf, useLeaf } from "./leaf";
import { openDeckAt, type SlideSpot } from "./open-at";
import { ownSlide, useLeftAt } from "./own-slide";
import { showKey } from "./show-keys";

/** The panel of the list with these keys, while a deck of it is leafed through. */
export function LeafPlace({ keys, byPath }: { keys: ListKeys; byPath: ReadonlyMap<string, DeckInfo> }) {
  const path = useLeaf((s) => (s.keys === keys ? s.path : null));
  const info = path === null ? undefined : byPath.get(path);
  const gone = path !== null && !info;
  useEffect(() => {
    if (gone) closeLeaf();
  }, [gone]);
  // With the list goes its panel.
  useEffect(
    () => () => {
      if (useLeaf.getState().keys === keys) closeLeaf(false);
    },
    [keys],
  );
  const pane = keys.el?.closest(".kasten-pane") ?? document.body;
  return info ? createPortal(<LeafPanel key={info.path} info={info} />, pane) : null;
}

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 };

/** A deck large at the right of its list. The arrows turn its slides, Enter opens it at the one shown, Escape goes back to the list. */
function LeafPanel({ info }: { info: DeckInfo }) {
  const box = useRef<HTMLDivElement>(null);
  const deck = useDeckPreview(info);
  const left = useLeftAt(info.path);
  const [turned, setTurned] = useState<number | null>(null);
  const count = deck?.slides.length ?? 0;
  const at = Math.max(0, Math.min(turned ?? (deck ? ownSlide(deck, left) : 0), count - 1));
  const slide = deck?.slides[at];
  const spot: SlideSpot | null = slide ? { slide: slide.id, at } : null;
  useEffect(() => {
    box.current?.focus({ preventScroll: true });
  }, []);

  const turn = (to: number) => setTurned(Math.max(0, Math.min(to, count - 1)));
  const open = (event: Parameters<typeof howFrom>[0]) => {
    closeLeaf(false);
    openDeckAt(info.path, spot, howFrom(event));
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const onButton = (event.target as Element).closest("button") !== null;
    const step = STEP[event.key];
    const asked = showKey(event.nativeEvent);
    if (event.key === "Escape") closeLeaf();
    else if (event.key === " " && !onButton) {
      if (!event.repeat) closeLeaf();
    } else if (event.key === "Enter" && !onButton) {
      if (!event.repeat) open(event);
    } else if (step !== undefined && !event.altKey && !event.ctrlKey && !event.metaKey) turn(at + step);
    else if (event.key === "Home") turn(0);
    else if (event.key === "End") turn(count - 1);
    else if (asked === "present") void presentDeckAt(info.path, spot);
    else if (asked === "rehearse") void rehearseDeck(info.path);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <div ref={box} role="dialog" aria-label={`Slides of ${info.title}`} tabIndex={-1} className="sh-panel" onKeyDown={onKeyDown}>
      <div className="sh-panel-head">
        <span className="sh-title min-w-0 flex-1" title={info.title}>
          {info.title}
        </span>
        <ShowActions info={info} spot={spot} />
        <IconButton icon="close" size="sm" label="Close" title="Close (Esc)" onClick={() => closeLeaf()} />
      </div>
      <button type="button" className="sh-panel-slide" aria-label={`Open at slide ${at + 1}`} disabled={!slide} onClick={open}>
        {deck ? <Sheets deck={deck} at={at} /> : null}
      </button>
      <div className="sh-panel-foot">
        <IconButton icon="chevron-left" size="sm" label="Previous slide" title="Previous slide (←)" disabled={at === 0} onClick={() => turn(at - 1)} />
        <span aria-live="polite">{info.problem ? "Cannot be read" : count > 0 ? `Slide ${at + 1} of ${count}` : ""}</span>
        <IconButton icon="chevron" size="sm" label="Next slide" title="Next slide (→)" disabled={at >= count - 1} onClick={() => turn(at + 1)} />
      </div>
    </div>
  );
}

/** The slide shown, and ready behind it the ones it can be turned to, so that turning draws nothing. */
function Sheets({ deck, at }: { deck: Deck; at: number }) {
  // The slide itself first, the ones round it a moment later.
  const [ahead, setAhead] = useState<number | null>(null);
  useEffect(() => {
    const timer = setTimeout(() => setAhead(at), 0);
    return () => clearTimeout(timer);
  }, [at]);
  const round = ahead ?? at;
  const drawn = [...new Set([at, ...(ahead === null ? [] : [round - 1, round + 1, round + 2])])].filter((index) => index >= 0 && index < deck.slides.length).sort((a, b) => a - b);
  return drawn.map((index) => (
    <span key={deck.slides[index]!.id} className="sh-sheet" data-shown={index === at ? "" : undefined}>
      <DeckThumb deck={deck} index={index} frame="fill" />
    </span>
  ));
}
