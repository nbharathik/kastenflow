// Slides taken out of one deck and put into another: what a copy holds, and the operations that put it in. Pure functions of the two decks, so
// the editor's clipboard and a host that copies slides between deck files do the same.

import type { Deck, DeckEngine, Element, Slide, Theme } from "@kasten-slides/wasm";

import { boxOf } from "../../theme/index.ts";
import { type SlidesClip, newStamp } from "../clipboard/format.ts";
import { lookForSlides } from "../clipboard/own-look.ts";
import { blankLayoutOf } from "./slides.ts";
import type { Box } from "./types.ts";

export type SlideOperations = Parameters<DeckEngine["applyBatch"]>[0];

/** An id for a slide that none of `taken` has: `s-` and eight characters of base 36, as the engine makes them. */
function freshSlideId(taken: ReadonlySet<string>): string {
  for (;;) {
    const id = `s-${Array.from({ length: 8 }, () => Math.floor(Math.random() * 36).toString(36)).join("")}`;
    if (!taken.has(id)) return id;
  }
}

/** Where the slots of a slide are: the boxes of the elements that take their place from the layout. */
function pinsOf(deck: Deck, slide: Slide): Record<string, Box> {
  const pins: Record<string, Box> = {};
  for (const element of slide.elements) {
    if (!element.placeholder) continue;
    const box = boxOf(deck.theme, slide.layout, element);
    if (box) pins[element.id] = box;
  }
  return pins;
}

/** The slide in a deck whose theme has no layout of its name: it gets one the theme has, and its slots become plain boxes where they were. */
function fitted(slide: Slide, deck: Deck, pins: Record<string, Box> | undefined): void {
  if (deck.theme.layouts.some((layout) => layout.name === slide.layout)) return;
  const layout = blankLayoutOf(deck) ?? deck.theme.layouts[0]?.name;
  if (!layout) return;
  slide.layout = layout;
  for (const element of slide.elements as (Element & { placeholder?: string | null })[]) {
    if (!element.placeholder) continue;
    delete element.placeholder;
    const box = pins?.[element.id];
    if (box) Object.assign(element, box);
  }
}

/** The slides `ids` of a deck, in its order, with what they need elsewhere; null when it has none of them. */
export function clipOf(deck: Deck, ids: readonly string[], cut = false): SlidesClip | null {
  const wanted = new Set(ids);
  const slides = deck.slides.filter((slide) => wanted.has(slide.id)).map((slide) => structuredClone(slide));
  if (slides.length === 0) return null;
  const pins: Record<string, Record<string, Box>> = {};
  for (const slide of slides) pins[slide.id] = pinsOf(deck, slide);
  const sections = (deck.sections ?? []).filter((section) => wanted.has(section.startsAt)).map((section) => ({ title: section.title, startsAt: section.startsAt }));
  return { v: 2, kind: "slides", stamp: newStamp(), slides, sections, pins, size: { w: deck.size.w, h: deck.size.h }, cut, look: lookForSlides(deck, slides) };
}

/**
 * The operation that adds the slides of a copy to `deck` after the slide `after` (at the end when there is none), and the id each has there, by
 * the id it had. An id the deck has, or that is in `taken`, is replaced; the new ones are added to `taken`. They take the deck's look; with
 * `ownLook` they keep that of the deck they come from. Slides from a deck of another size are refitted to this one as the engine refits a
 * deck whose page size changes.
 */
export function addingOf(deck: Deck, clip: SlidesClip, options: { after?: string; ownLook?: boolean; taken?: Set<string> } = {}): { operation: SlideOperations[number]; renamed: Map<string, string> } {
  const taken = options.taken ?? new Set(deck.slides.map((slide) => slide.id));
  const renamed = new Map<string, string>();
  const own = options.ownLook ? clip.look?.theme : undefined;
  const slides = clip.slides.map((original) => {
    const slide = structuredClone(original);
    const id = !slide.id || taken.has(slide.id) ? freshSlideId(taken) : slide.id;
    taken.add(id);
    renamed.set(original.id, id);
    slide.id = id;
    // A slide that keeps its look brings its layout with it.
    if (!own?.layouts.some((layout) => layout.name === slide.layout)) fitted(slide, deck, clip.pins[original.id]);
    return slide;
  });
  const { size } = clip;
  const apart = size !== undefined && (size.w !== deck.size.w || size.h !== deck.size.h);
  const { after } = options;
  return { operation: ["add_slides", { slides, ...(after ? { after } : {}), ...(apart ? { fromSize: { w: size.w, h: size.h } } : {}), ...(own ? { ownLook: own } : {}) }], renamed };
}

export { looksOtherwise } from "../clipboard/own-look.ts";

/** The theme of the deck with only the layouts these slides are on: what they need to look as they do. */
export const themeOfSlides = (deck: Deck, slides: readonly Slide[]): Theme => lookForSlides(deck, slides).theme;
