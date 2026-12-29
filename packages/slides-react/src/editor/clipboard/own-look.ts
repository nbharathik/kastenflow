// The look a copy carries, so that what is pasted into another deck can keep it: the theme it was made in, without the layouts it does
// not need. The pictures of it stay in the host's store, where both decks find them.

import type { Deck, Element, Slide, Theme } from "@kasten-slides/wasm";

import { withoutFollowing } from "../brand/following.ts";
import { placeholderOf } from "../../theme/index.ts";
import type { ClipLook } from "./format.ts";

/** The theme with only these layouts. */
const themeWith = (theme: Theme, layouts: ReadonlySet<string>): Theme => ({ ...withoutFollowing(theme), layouts: theme.layouts.filter((layout) => layouts.has(layout.name)) });

export const lookForSlides = (deck: Deck, slides: readonly Slide[]): ClipLook => ({ deck: deck.id, theme: themeWith(deck.theme, new Set(slides.map((slide) => slide.layout))) });

/** The look for elements copied from a slide on `layout`. They lose their slots, so the text style each took from its slot is said beside them. */
export function lookForElements(deck: Deck, layout: string, elements: readonly Element[]): ClipLook {
  const styles: Record<string, string> = {};
  for (const element of elements) {
    const style = placeholderOf(deck.theme, layout, element)?.style;
    if (style) styles[element.id] = style;
  }
  // What stands behind every slide is no part of an element's look.
  const { master: _master, ...theme } = themeWith(deck.theme, new Set());
  return { deck: deck.id, theme, ...(Object.keys(styles).length > 0 ? { styles } : {}) };
}

/** The elements with the text style of the slot each came from on its words. */
export function styledElements(elements: readonly Element[], look: ClipLook): Element[] {
  return elements.map((element) => {
    const copy = structuredClone(element);
    const style = look.styles?.[element.id];
    if (style && (copy.type === "text" || copy.type === "shape")) for (const paragraph of copy.text?.paragraphs ?? []) paragraph.style ??= style;
    return copy;
  });
}

/** Whether a copy would look otherwise with its own look than with this deck's: it comes from another deck, and that has another theme. */
export function looksOtherwise(look: ClipLook | undefined, deck: Deck): look is ClipLook {
  if (!look?.theme?.colors || look.deck === deck.id) return false;
  const { theme } = look;
  const said = ({ colors, fonts, textStyles, parts }: Theme) => JSON.stringify([colors, fonts, textStyles, parts ?? null]);
  if (said(theme) !== said(deck.theme)) return true;
  if (theme.layouts.length === 0) return false;
  const layouts = theme.layouts.map((layout) => deck.theme.layouts.find((here) => here.name === layout.name) ?? null);
  return JSON.stringify([theme.master ?? [], theme.layouts]) !== JSON.stringify([deck.theme.master ?? [], layouts]);
}
