// What a slide in the deck of kept slides remembers beside itself: the name it goes by, where it comes from, and the slide as it was there.
// It stands in fields of the deck file that an app without them keeps and passes over.
//
// In that deck a slide wears its own look written out, so that a person sees it as it was. A copy that is to take another deck's look must
// start from the slide that still says "the accent colour" and not which colour that was: for that the slide as it was is kept with its theme,
// and used for as long as nobody changed the kept one.

import { type Deck, DeckEngine, type Slide, type Theme } from "@kasten-slides/wasm";

import { contentHash } from "../../workspace/preview/vault-text";

/** On the deck: `true`, it is the deck of kept slides (`deck::KEPT` in the core). On a slide of it: a `KeptMark`. */
export const KEPT = "x-kept";

export interface KeptMark {
  name: string;
  /** When it was kept, in milliseconds since 1970. */
  at: number;
  from: { deck: string; deckTitle: string; slide: string };
  /** The slide as it was, and what it needs to be drawn so. */
  was?: { slide: Slide; theme: Theme; size: Deck["size"]; deck: string };
  /** The kept slide as it was put in the deck. */
  sig?: string;
}

type Marked = Slide & { [KEPT]?: unknown };

export const markOf = (slide: Slide): KeptMark | null => {
  const mark = (slide as Marked)[KEPT] as Partial<KeptMark> | undefined;
  return mark && typeof mark === "object" && typeof mark.name === "string" ? (mark as KeptMark) : null;
};

export const withMark = (slide: Slide, mark: KeptMark): Slide => ({ ...slide, [KEPT]: mark }) as Slide;

/** The JSON of a value with its keys in one order, whoever wrote them. */
const plain = (value: unknown): string => JSON.stringify(value, (_, inner: unknown) => (inner && typeof inner === "object" && !Array.isArray(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1))) : inner));

/** Names a slide's content, its place and mark aside. */
export function signOf(slide: Slide): string {
  const { [KEPT]: _mark, backup: _backup, hidden: _hidden, ...rest } = slide as Marked;
  return contentHash(plain(rest));
}

/** A slide put on a deck of its own, with every layout a talk needs and the look the slide has. */
function deckOf(id: string, was: NonNullable<KeptMark["was"]>): Deck {
  const blank = DeckEngine.create("Slides", "Light", 1, { size: { w: was.size.w, h: was.size.h } });
  try {
    const own = new Set(was.theme.layouts.map((layout) => layout.name));
    const styles = new Set(Object.keys(was.theme.textStyles));
    const others = blank.deck.theme.layouts.filter((layout) => !own.has(layout.name) && layout.placeholders.every((slot) => !slot.style || styles.has(slot.style)));
    return { ...blank.deck, id: was.deck, size: was.size, theme: { ...was.theme, layouts: [...was.theme.layouts, ...others] }, slides: [{ ...was.slide, id }], sections: [] };
  } finally {
    blank.dispose();
  }
}

/** The slide `id` of the deck of kept slides in the deck it came from, as far as that is known; null when it was changed since, or never was elsewhere. */
export function asItWas(deck: Deck, id: string): Deck | null {
  const slide = deck.slides.find((one) => one.id === id);
  if (!slide) return null;
  const mark = markOf(slide);
  return mark?.was && mark.sig === signOf(slide) ? deckOf(id, mark.was) : null;
}
