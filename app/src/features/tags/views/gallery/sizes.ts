// How large a gallery's cards are. Every card of a gallery has the same
// height, from the view's settings alone, so that a long gallery can draw only
// the lines in view and still know where each one is. Pure.

import type { CardPreview, CardSize } from "../shown";

/** The least a card is wide, its picture's height, and how many first lines it shows. */
const SIZES: Record<CardSize, { width: number; picture: number; lines: number }> = {
  small: { width: 200, picture: 96, lines: 3 },
  medium: { width: 260, picture: 136, lines: 5 },
  large: { width: 340, picture: 188, lines: 8 },
};
export const GAP = 16;
const PAD = 12;
const TEXT_LINE = 18;
/** The title has room for two lines; a property has one. */
const TITLE = 40;
const FACT = 20;

export interface CardShape {
  minWidth: number;
  /** The height of what stands above the title; 0 for nothing. */
  top: number;
  lines: number;
  height: number;
}

/** `pictures`: whether any page shown has a cover. Without one, no card keeps room for it. */
export function cardShape(size: CardSize, preview: CardPreview, facts: number, pictures: boolean): CardShape {
  const { width, picture, lines } = SIZES[size];
  const top = preview === "text" ? lines * TEXT_LINE + PAD : preview === "cover" && pictures ? picture : 0;
  return { minWidth: width, top, lines, height: top + PAD + TITLE + (facts > 0 ? 6 + facts * FACT : 0) + PAD };
}

/** Cards side by side in `width` pixels; a few where it cannot be measured. */
export const columnsIn = (width: number, minWidth: number): number => (width > 0 ? Math.max(1, Math.floor((width + GAP) / (minWidth + GAP))) : 3);
