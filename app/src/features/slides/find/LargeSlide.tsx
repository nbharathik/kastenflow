import type { KeyboardEvent } from "react";

import type { DeckInfo } from "../../../lib/vault/types";
import { IconButton } from "../../../ui/Button";
import { Modal } from "../../../ui/Modal";
import type { Direction } from "../../../ui/list-core";
import { useDeckPreview } from "../previews";
import { SlidePicture, UNTITLED } from "./FoundSlide";
import type { SlideRef } from "./slide-ref";

const STEPS: Record<string, Direction> = { ArrowLeft: "left", ArrowRight: "right", ArrowUp: "up", ArrowDown: "down", Home: "first", End: "last" };

/** What `useDeckPreview` needs to know of a deck that was found. */
export const infoOf = (deck: { path: string; title: string; of: number; modified: number }): DeckInfo => ({ path: deck.path, title: deck.title, project: null, slides: deck.of, modified: deck.modified, size: 0, problem: null });

interface Props {
  slide: SlideRef;
  modified: number;
  picked: boolean;
  /** What Enter does: "Open". */
  open: string;
  onStep(to: Direction): void;
  onPick(): void;
  /** The slide shown, or the one before or after it, with its number. */
  onOpen(event: KeyboardEvent | undefined, slide: string, number: number): void;
  onClose(): void;
}

/** A slide large, with the ones before and after it in its deck small beside it. The arrows go on through what was found, X picks, Enter opens. */
export function LargeSlide({ slide, modified, picked, open, onStep, onPick, onOpen, onClose }: Props) {
  const deck = useDeckPreview(infoOf({ path: slide.deck, title: slide.deckTitle, of: slide.of, modified }));
  const at = deck?.slides.findIndex((one) => one.id === slide.slide) ?? -1;
  const beside = (by: number) => {
    const other = at < 0 ? undefined : deck?.slides[at + by];
    return (
      <span className="sf-beside">
        {other && (
          <button type="button" tabIndex={-1} aria-label={`${open} slide ${at + by + 1}`} title={`Slide ${at + by + 1}`} onClick={() => onOpen(undefined, other.id, at + by + 1)}>
            <SlidePicture deck={deck} slide={other.id} />
          </button>
        )}
      </span>
    );
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const onButton = (event.target as HTMLElement).closest("button") !== null;
    const to = STEPS[event.key];
    if (to) onStep(to);
    else if (event.key === " " && !onButton && !event.repeat) onClose();
    else if (event.key.toLowerCase() === "x") onPick();
    else if (event.key === "Enter" && !onButton) onOpen(event, slide.slide, slide.number);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <Modal label={slide.title || UNTITLED} onClose={onClose} className="sf-large">
      <div onKeyDown={onKeyDown} tabIndex={-1} ref={(box) => box?.focus({ preventScroll: true })} className="outline-none">
        <div className="sf-large-row">
          {beside(-1)}
          <span className="sf-large-picture">
            <SlidePicture deck={deck} slide={slide.slide} />
          </span>
          {beside(1)}
        </div>
        <div className="sf-large-foot">
          <span className="min-w-0 flex-1">
            <span className="block truncate text-14 font-semibold">{slide.title || UNTITLED}</span>
            <span className="block truncate text-12 text-muted">
              slide {slide.number} of {slide.of} in {slide.deckTitle}
            </span>
          </span>
          <button type="button" className="ui-chip" aria-pressed={picked} title="Pick (X)" onClick={onPick}>
            {picked ? "Picked" : "Pick"}
          </button>
          <button type="button" className="ui-btn" onClick={() => onOpen(undefined, slide.slide, slide.number)}>
            {open}
          </button>
          <IconButton icon="close" label="Close" title="Close (Space)" onClick={onClose} />
        </div>
      </div>
    </Modal>
  );
}
