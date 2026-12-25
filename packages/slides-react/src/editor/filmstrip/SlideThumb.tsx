import { type Deck, type HeaderFooter, type Slide, type Theme, citationOrder } from "@kasten-slides/wasm";
import { type JSX, memo, useCallback, useMemo } from "react";

import { undecided } from "../../animation/undecided.ts";
import { SlideView } from "../../render/index.ts";
import type { ImageUrl } from "../../render/index.ts";
import type { EditorSession } from "../session/session.ts";
import { thumbHeight } from "./model.ts";
import "./thumb.css";

export interface SlideThumbProps {
  /** What a slide is drawn with besides its own content: the deck's theme, size and slide-number setting. */
  deck: Deck;
  slide: Slide;
  /** The slide's place in the deck, from 1, and the number of slides: what a slide number field says. */
  number: number;
  count: number;
  /** The width it is drawn at, in CSS pixels. */
  width: number;
  imageUrl: ImageUrl;
}

function Thumb({ deck, slide, number, count, width, imageUrl }: SlideThumbProps): JSX.Element {
  const scale = width / deck.size.w;
  return (
    <div className="ks-thumb" style={{ width, height: thumbHeight(deck.size, width) }}>
      <SlideView
        deck={deck}
        slide={undecided(slide)}
        number={number}
        count={count}
        mode="thumbnail"
        imageUrl={imageUrl}
        style={{ position: "absolute", left: 0, top: 0, transform: `scale(${scale})`, transformOrigin: "0 0" }}
      />
    </div>
  );
}

/** The same footer and date in two objects (the deck's, as a change of them makes a new one each). */
function sameFooter(a: HeaderFooter | null | undefined, b: HeaderFooter | null | undefined): boolean {
  return a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** The order the deck's works are numbered in, as one text: a citation is drawn with its work's number. */
const numbering = (deck: Deck): string => citationOrder(deck).join("\u0001");

const naming = new WeakMap<Theme, boolean>();

/** Whether a theme writes the name of the talk or of the section on its slides; few do. */
function namesTalk(theme: Theme): boolean {
  let names = naming.get(theme);
  if (names === undefined) {
    names = /"field":"(deckTitle|sectionTitle)"/.test(JSON.stringify([theme.master, theme.layouts]));
    naming.set(theme, names);
  }
  return names;
}

/** The names of the talk and of its sections as one text, for a theme that writes them on its slides; else nothing. */
const namesOf = (deck: Deck): string => (namesTalk(deck.theme) ? JSON.stringify([deck.title, deck.sections ?? []]) : "");

/** Whether two decks draw a slide the same: only the parts of the deck a slide is drawn with count. */
function sameDeck(a: Deck, b: Deck): boolean {
  return (
    a === b ||
    (a.present.language === b.present.language &&
      a.theme === b.theme &&
      a.size.w === b.size.w &&
      a.size.h === b.size.h &&
      a.present.slideNumbers === b.present.slideNumbers &&
      a.present.stepLabel === b.present.stepLabel &&
      sameFooter(a.present.headerFooter, b.present.headerFooter) &&
      namesOf(a) === namesOf(b) &&
      numbering(a) === numbering(b))
  );
}

/** Whether two thumbnails would be drawn the same. */
function same(a: SlideThumbProps, b: SlideThumbProps): boolean {
  return (
    a.slide === b.slide &&
    sameDeck(a.deck, b.deck) &&
    a.number === b.number &&
    a.count === b.count &&
    a.width === b.width &&
    a.imageUrl === b.imageUrl
  );
}

/**
 * A slide drawn small: the slide at its own size, scaled down from the top
 * left into a box of the width asked for. The engine shares the slides that an
 * edit did not touch, so an edit draws again only the thumbnail of the slide
 * it changed.
 */
export const SlideThumb = memo(Thumb, same);

/** The address of an image in the deck, from the host; the same function for as long as the session lasts, so images are not drawn again. */
export function useImageUrl(session: EditorSession): ImageUrl {
  return useCallback((path: string) => session.host.imageUrl(path), [session]);
}

/**
 * The deck to draw thumbnails with. It stays the same object until the theme,
 * the size, the language, the slide-number setting, the header and footer, a name the theme
 * writes on its slides or the numbering of the citations changes, so that views of
 * single slides are not asked to draw again whenever any slide changes.
 */
export function useThumbDeck(deck: Deck): Deck {
  const { theme, size, present } = deck;
  const footer = JSON.stringify(present.headerFooter ?? null);
  const works = numbering(deck);
  const names = namesOf(deck);
  return useMemo(() => deck, [names, present.language, theme, size.w, size.h, present.slideNumbers, present.stepLabel, footer, works]);
}
