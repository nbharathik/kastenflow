import type { Deck } from "@kasten-slides/wasm";
import { memo, useRef } from "react";

import type { DeckHits, SlideHit } from "../../../lib/vault/types";
import { IconButton } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { useRowState } from "../../../ui/Row";
import { useRowList } from "../../../ui/RowList";
import { DeckThumb } from "../DeckThumb";
import { useInView } from "../use-in-view";
import { useDrawTurn } from "./draw-turns";
import { Marked } from "./Marked";

export const UNTITLED = "Slide without a title";

/** "in 5 decks", or how often a slide stands in the one deck. */
export function copiesLabel(deck: string, copies: SlideHit["copies"]): string {
  const decks = new Set([deck, ...copies.map((copy) => copy.path)]).size;
  return decks > 1 ? `in ${decks} decks` : `${copies.length + 1} times in this deck`;
}

/** The picture of one slide of a deck, by the slide's id. The deck may have changed since the slide was found. */
export function SlidePicture({ deck, slide }: { deck: Deck | null; slide: string }) {
  const at = deck?.slides.findIndex((one) => one.id === slide) ?? -1;
  return <DeckThumb deck={at < 0 ? null : deck} index={Math.max(at, 0)} />;
}

interface Props {
  id: string;
  deck: DeckHits;
  hit: SlideHit;
  /** The deck as it was read for its pictures; null until then. */
  preview: Deck | null;
  onMore(id: string, button: HTMLElement): void;
  onCopies(id: string, button: HTMLElement): void;
}

/** One slide that was found: its picture, its title and the words around what was found. */
export const FoundSlide = memo(function FoundSlide({ id, deck, hit, preview, onMore, onCopies }: Props) {
  const keys = useRowList()!.keys;
  const { current, picked } = useRowState(id);
  const box = useRef<HTMLDivElement>(null);
  const near = useInView(box);
  const drawn = useDrawTurn(near && preview !== null);
  const title = hit.title || UNTITLED;
  const tab = current ? 0 : -1;
  return (
    <div ref={box} id={keys.domId(id)} data-row={id} data-current={current ? "" : undefined} data-picked={picked ? "" : undefined} role="row" aria-selected={picked} className="sf-card ui-row">
      <span role="gridcell" className="sf-pick ui-row-pick" data-pick="">
        <span role="checkbox" aria-checked={picked} aria-label={`Pick ${title}`} className="ui-row-check">
          <Icon name="check" className="size-3" />
        </span>
      </span>
      <span role="gridcell" className="sf-main">
        <span className="sf-picture" data-thumb={drawn ? "drawn" : "waiting"}>
          {drawn && <SlidePicture deck={preview} slide={hit.id} />}
        </span>
        <span className="sf-title" title={title}>
          {hit.title ? <Marked text={hit.title} ranges={hit.titleRanges} /> : UNTITLED}
        </span>
        <span className="sf-snippet">
          {hit.inNotes && "Notes: "}
          <Marked text={hit.snippet} ranges={hit.ranges} />
        </span>
      </span>
      <span role="gridcell" className="sf-facts">
        <span>
          slide {hit.number} of {deck.of}
        </span>
        {hit.copies.length > 0 && (
          <button type="button" tabIndex={tab} aria-haspopup="menu" className="sf-copies" onClick={(event) => onCopies(id, event.currentTarget)}>
            {copiesLabel(deck.path, hit.copies)}
          </button>
        )}
      </span>
      <span role="gridcell" className="sf-more ui-row-actions">
        <IconButton icon="more" size="sm" label={`More for ${title}`} title="More" aria-haspopup="menu" tabIndex={tab} onClick={(event) => onMore(id, event.currentTarget)} />
      </span>
    </div>
  );
});
