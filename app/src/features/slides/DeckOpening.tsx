import { SlideView } from "@kasten-slides/react";
import type { Deck } from "@kasten-slides/wasm";
import { useMemo } from "react";

import { useElementSize } from "../../lib/use-element-size";
import { fileUrl } from "../../lib/vault/file-url";
import { stageOf } from "./deck-stage";
import { deckUi } from "./deck-ui";
import { keptPreview } from "./previews";

/** The room the editor leaves round the slide, both sides together. */
const PADDING = 48;

const imageUrl = (path: string) => fileUrl(path) ?? undefined;

function read(text: string | undefined): Deck | null {
  if (text === undefined) return null;
  try {
    return JSON.parse(text) as Deck;
  } catch {
    // The editor says what is wrong with the file.
    return null;
  }
}

/** A deck on its way: the slide it opens on, where the editor will have it, so that only the editor's bars come in round it. `text` is the
 * file, once it is read. */
export function DeckOpening({ path, text }: { path: string; text?: string | undefined }) {
  const [box, room] = useElementSize<HTMLDivElement>();
  const deck = useMemo(() => read(text) ?? keptPreview(path), [path, text]);
  const left = deckUi(path);
  const slide = left?.view && left.view !== "edit" ? undefined : (deck?.slides.find((one) => one.id === left?.slideId) ?? deck?.slides[0]);
  const stage = stageOf(path);
  const [wide, high] = [room.w - stage.left - stage.right, room.h - stage.top - stage.bottom];
  const zoom = deck ? Math.min((wide - PADDING) / deck.size.w, (high - PADDING) / deck.size.h) : 0;
  return (
    <div ref={box} className="relative size-full" role="status" aria-busy="true">
      <span className="sr-only">Opening the deck…</span>
      <div className="absolute bg-well" style={stage} aria-hidden="true">
        {deck && slide && zoom > 0 && (
          <div
            className="absolute overflow-hidden shadow-lift"
            style={{ left: (wide - deck.size.w * zoom) / 2, top: (high - deck.size.h * zoom) / 2, width: deck.size.w * zoom, height: deck.size.h * zoom }}
          >
            <div style={{ width: deck.size.w, height: deck.size.h, transform: `scale(${zoom})`, transformOrigin: "0 0" }}>
              <SlideView deck={deck} slide={slide} number={deck.slides.indexOf(slide) + 1} count={deck.slides.length} mode="thumbnail" imageUrl={imageUrl} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
