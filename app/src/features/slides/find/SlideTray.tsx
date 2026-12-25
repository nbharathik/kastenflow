import { memo } from "react";

import { Button } from "../../../ui/Button";
import { useDecks } from "../store";
import { useDeckPreview } from "../previews";
import { SlidePicture, UNTITLED } from "./FoundSlide";
import { idOf } from "./found";
import { infoOf } from "./LargeSlide";
import type { SlideRef } from "./slide-ref";
import { type TrayOf, setTray } from "./tray";
import { slidesWord } from "./words";

const Small = memo(function Small({ slide, onRemove }: { slide: SlideRef; onRemove(id: string): void }) {
  const modified = useDecks((s) => s.list.find((deck) => deck.path === slide.deck)?.modified ?? 0);
  const deck = useDeckPreview(infoOf({ path: slide.deck, title: slide.deckTitle, of: slide.of, modified }));
  const name = `${slide.title || UNTITLED}, slide ${slide.number} in ${slide.deckTitle}`;
  return (
    <button type="button" className="sf-small" aria-label={`Let go of ${name}`} title={`${name}. Click to let go.`} onClick={() => onRemove(idOf(slide))}>
      <SlidePicture deck={deck} slide={slide.slide} />
    </button>
  );
});

interface Props {
  of: TrayOf;
  slides: readonly SlideRef[];
  /** In an editor: puts them into its deck. */
  onInsert?(): void;
  onNewDeck(): void;
  onCopy(): void;
}

/** The slides picked so far, from any deck and any search, and what can be done with them. */
export function SlideTray({ of, slides, onInsert, onNewDeck, onCopy }: Props) {
  if (slides.length === 0) return null;
  const remove = (id: string) => setTray(of, slides.filter((slide) => idOf(slide) !== id));
  return (
    <div role="toolbar" aria-label="Picked slides" className="sf-tray">
      <span role="status" className="shrink-0 text-13 font-medium">
        {slides.length.toLocaleString()} picked
      </span>
      <span className="sf-tray-slides">
        {slides.map((slide) => (
          <Small key={idOf(slide)} slide={slide} onRemove={remove} />
        ))}
      </span>
      {onInsert ? (
        <Button tone="primary" onClick={onInsert}>
          Insert {slidesWord(slides.length)}
        </Button>
      ) : (
        <>
          <Button onClick={onNewDeck}>New deck from these</Button>
          <Button onClick={onCopy}>Copy to…</Button>
        </>
      )}
      <Button tone="quiet" title="Let go (Esc)" onClick={() => setTray(of, [])}>
        Let go
      </Button>
    </div>
  );
}
