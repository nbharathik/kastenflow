import type { Deck } from "@kasten-slides/wasm";
import { type MouseEvent, type PointerEvent, useEffect, useMemo, useState } from "react";

import { useElementSize } from "../../../lib/use-element-size";
import { whenIdle } from "../../../lib/idle";
import type { DeckInfo } from "../../../lib/vault/types";
import { DeckThumb } from "../DeckThumb";
import { useDeckPreview } from "../previews";
import { makesPictures, RANK, type Wanted, wantPictures } from "./make-pictures";
import { turnTo } from "./open-at";
import { ownSlide, useLeftAt } from "./own-slide";
import { useNear } from "./near";
import { type Stamps, pictureKey, widthFor } from "./picture-key";
import { keepFace, useFace, usePicture } from "./pictures";
import { needStamps, useStamps } from "./stamps";
import { useTurn } from "./turns";

/** Slides of one deck made ahead to leaf through, at most: a long deck's others are made as the pointer comes to them. */
const MOST_AHEAD = 60;

/** The deck of a card and the slide it shows by itself. */
export interface CardDeck {
  deck: Deck | null;
  /** The slide it was left at, or the title slide. */
  own: number;
}

/** Reads a card's deck once the card has been near the window and its turn has come. */
export function useCardDeck(info: DeckInfo, near: boolean): CardDeck {
  const face = useFace(info.path);
  const turn = useTurn(near, face !== undefined);
  const read = useDeckPreview(info, turn);
  const left = useLeftAt(info.path);
  // A file someone wrote by hand may leave out what a slide is drawn with.
  const deck = Array.isArray(read?.slides) && read.theme && read.present && read.size ? read : null;
  // Before it is read, where it was left is known already.
  return { deck, own: deck ? ownSlide(deck, left) : (left?.at ?? 0) };
}

/** The pictures of a deck a card wants: the slide under the pointer, its own, then, with `all`, the others. */
function wantedOf(deck: Deck, own: number, leaf: number | null, width: number, stamps: Stamps, all: boolean): Wanted[] {
  const list: Wanted[] = [];
  const add = (index: number, rank: Wanted["rank"]) => {
    const named = pictureKey(deck, index, width, stamps);
    if (named) list.push({ ...named, deck, index, width, rank });
  };
  if (leaf !== null) add(leaf, RANK.now);
  add(own, RANK.face);
  if (all) for (let index = 0; index < Math.min(deck.slides.length, MOST_AHEAD); index++) if (index !== own && index !== leaf) add(index, leaf === null ? RANK.ahead : RANK.near);
  return list;
}

/**
 * The picture of a deck. The pointer moved across it leafs through the slides, left to right, with a line at the foot for where; a press
 * then opens the deck at the slide shown. A kept picture shows at once; until there is one, the slide itself is drawn.
 */
export function CardPicture({ info, leafs = false, numbered = false, onDeck }: { info: DeckInfo; leafs?: boolean; numbered?: boolean; onDeck?: (deck: Deck | null) => void }) {
  const [box, room] = useElementSize<HTMLSpanElement>();
  const near = useNear(box);
  const { deck, own } = useCardDeck(info, near);
  const face = useFace(info.path);
  const stamps = useStamps((s) => s.stamps);
  const [leaf, setLeaf] = useState<number | null>(null);
  const [me] = useState(() => ({}));
  const width = widthFor(room.w);
  const count = deck?.slides.length ?? 0;
  const index = leaf === null ? own : Math.max(0, Math.min(leaf, count - 1));
  const named = useMemo(() => (deck && count > 0 ? pictureKey(deck, index, width, stamps) : null), [deck, count, index, width, stamps]);
  // Before the deck is read, what its card showed last.
  const key = deck ? (named?.key ?? null) : (face?.key ?? null);
  const url = usePicture(key);

  useEffect(() => {
    onDeck?.(deck);
  }, [onDeck, deck]);
  useEffect(() => {
    if (deck && near && count > 0 && named === null) needStamps();
  }, [deck, near, count, named]);
  useEffect(() => {
    if (!deck || !near || count === 0 || !makesPictures()) return;
    wantPictures(me, wantedOf(deck, own, leaf, width, stamps, false));
    // Naming all slides takes a moment too, which a card that is only scrolled past does not need.
    const stop = leafs ? whenIdle(() => wantPictures(me, wantedOf(deck, own, leaf, width, stamps, true))) : () => {};
    return () => {
      stop();
      wantPictures(me, []);
    };
  }, [me, deck, near, count, own, leaf, width, stamps, leafs]);
  // What the card shows by itself is what it begins with next time.
  useEffect(() => {
    if (leaf === null && url && named?.lasting) keepFace(info.path, { key: named.key, modified: info.modified, size: info.size });
  }, [leaf, url, named, info.path, info.modified, info.size]);

  const leafing = leafs && count > 1;
  const onMove = (event: PointerEvent<HTMLElement>) => {
    // A finger that moves scrolls. A list that scrolls under a still pointer sends moves of nothing.
    if (event.pointerType === "touch" || (event.movementX === 0 && event.movementY === 0)) return;
    const at = event.currentTarget.getBoundingClientRect();
    if (at.width > 0) setLeaf(Math.max(0, Math.min(count - 1, Math.floor(((event.clientX - at.left) / at.width) * count))));
  };
  // Before the list opens the deck: it opens where it was left, which is now here.
  const onPress = (event: MouseEvent<HTMLElement>) => {
    const slide = deck?.slides[index];
    const picks = event.shiftKey && event.currentTarget.closest("[data-picking]") !== null;
    if (leaf !== null && slide && event.button < 2 && !picks) turnTo(info.path, { slide: slide.id, at: index });
  };
  return (
    <span
      ref={box}
      data-thumb={near ? "drawn" : "waiting"}
      data-slide-shown={count > 0 ? index + 1 : undefined}
      className="sh-thumb"
      onPointerMove={leafing ? onMove : undefined}
      onPointerLeave={leafing ? () => setLeaf(null) : undefined}
      onClick={leafing ? onPress : undefined}
      onAuxClick={leafing ? onPress : undefined}
    >
      <Slide url={url} deck={near ? deck : null} index={index} near={near} />
      {numbered && info.slides > 0 && <span className="sh-number">{`${index + 1} of ${count || info.slides}`}</span>}
      {leaf !== null && <span className="sh-leaf" aria-hidden="true" style={{ left: `${(index / count) * 100}%`, width: `${100 / count}%` }} />}
    </span>
  );
}

/** The kept picture, over the slide drawn as it is until the picture is there. */
function Slide({ url, deck, index, near }: { url: string | undefined; deck: Deck | null; index: number; near: boolean }) {
  const [loaded, setLoaded] = useState(false);
  // With a picture from the beginning the slide is not drawn at all.
  const [began] = useState(() => url === undefined);
  // From one picture to the next the browser keeps the first until the second is there; only the first of all has the slide under it.
  const bare = near && (!url || (began && !loaded));
  return (
    <>
      {bare && <DeckThumb deck={deck} index={index} frame="fill" />}
      {url && <img src={url} alt="" draggable={false} decoding="sync" className="sh-shot" onLoad={() => setLoaded(true)} />}
    </>
  );
}
