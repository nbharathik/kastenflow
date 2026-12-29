// The arithmetic of a column that draws only the cards in view: how high a
// card will be before it was drawn, and which cards a stretch of the column
// holds. Pure, table-tested.

/** The room under each card, which its slot holds. */
export const GAP = 6;

/** What a card holds, in the numbers of cards.css. */
export interface CardShape {
  lines: number;
  values: number;
  preview: "cover" | "text" | "none";
}

export const estimate = ({ lines, values, preview }: CardShape): number => GAP + 18 + lines * 20 + (values > 0 ? 4 + values * 20 : 0) + (preview === "none" ? 0 : 58);

/** Where each card begins, and at the end how high they are together. */
export function offsets(heights: readonly number[]): number[] {
  const out = [0];
  for (const height of heights) out.push(out[out.length - 1]! + height);
  return out;
}

/** The card at `y`, by halving. */
export function cardAt(tops: readonly number[], y: number): number {
  let low = 0;
  let high = tops.length - 2;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (tops[middle]! <= y) low = middle;
    else high = middle - 1;
  }
  return Math.max(0, low);
}

export interface Range {
  from: number;
  /** The first one not drawn. */
  to: number;
}

/** The cards between `top` and `bottom` with `more` on either side. */
export function rangeOf(tops: readonly number[], top: number, bottom: number, more: number): Range {
  const count = tops.length - 1;
  if (count <= 0) return { from: 0, to: 0 };
  return { from: Math.max(0, cardAt(tops, top) - more), to: Math.min(count, cardAt(tops, bottom) + 1 + more) };
}
