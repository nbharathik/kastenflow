import type { Deck } from "@kasten-slides/wasm";
import { useEffect, useMemo, useState } from "react";

import { useElementSize } from "../../../lib/use-element-size";
import type { DeckInfo } from "../../../lib/vault/types";
import { DeckThumb } from "../DeckThumb";
import { useDeckPreview } from "../previews";
import { makesPictures, RANK, wantPictures } from "./make-pictures";
import { ownSlide, useLeftAt } from "./own-slide";
import { useNear } from "./near";
import { pictureKey, widthFor } from "./picture-key";
import { keepFace, useFace, usePicture } from "./pictures";
import { needStamps, useStamps } from "./stamps";
import { useTurn } from "./turns";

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

/** The picture of a deck: the slide it was left at, and always that one. A kept picture shows at once; until there is one, the slide itself is drawn. */
export function CardPicture({ info, numbered = false, onDeck }: { info: DeckInfo; numbered?: boolean; onDeck?: (deck: Deck | null) => void }) {
  const [box, room] = useElementSize<HTMLSpanElement>();
  const near = useNear(box);
  const { deck, own } = useCardDeck(info, near);
  const face = useFace(info.path);
  const stamps = useStamps((s) => s.stamps);
  const [me] = useState(() => ({}));
  const width = widthFor(room.w);
  const count = deck?.slides.length ?? 0;
  const named = useMemo(() => (deck && count > 0 ? pictureKey(deck, own, width, stamps) : null), [deck, count, own, width, stamps]);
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
    if (!deck || !near || !named || !makesPictures()) return;
    wantPictures(me, [{ ...named, deck, index: own, width, rank: RANK.face }]);
    return () => wantPictures(me, []);
  }, [me, deck, near, named, own, width]);
  // What the card shows is what it begins with next time.
  useEffect(() => {
    if (url && named?.lasting) keepFace(info.path, { key: named.key, modified: info.modified, size: info.size });
  }, [url, named, info.path, info.modified, info.size]);

  return (
    <span ref={box} data-thumb={near ? "drawn" : "waiting"} data-slide-shown={count > 0 ? own + 1 : undefined} className="sh-thumb">
      <Slide url={url} deck={near ? deck : null} index={own} near={near} />
      {numbered && info.slides > 0 && <span className="sh-number">{`${own + 1} of ${count || info.slides}`}</span>}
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
