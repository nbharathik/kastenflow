// How the cards of the Slides home lie, worked out from the width there is. The heights are known before anything is drawn, so a list of
// thousands can draw only the lines in view.

/** No card is narrower, unless the pane is. */
const CARD_MIN = 220;
export const CARD_GAP = 20;
/** The three lines under the picture (home.css draws them this high). */
const CARD_TEXT = 68;

export interface Shelf {
  columns: number;
  /** The picture's height. */
  picture: number;
  /** One line of cards with the gap under it. */
  line: number;
}

export function shelfOf(width: number): Shelf {
  const room = width > 0 ? width : CARD_MIN;
  const columns = Math.max(1, Math.floor((room + CARD_GAP) / (CARD_MIN + CARD_GAP)));
  const card = (room - CARD_GAP * (columns - 1)) / columns;
  const picture = Math.round((card * 9) / 16);
  return { columns, picture, line: picture + CARD_TEXT + CARD_GAP };
}

/** The decks in lines of `columns`. */
export function linesOf<T>(items: readonly T[], columns: number): T[][] {
  const lines: T[][] = [];
  for (let i = 0; i < items.length; i += columns) lines.push(items.slice(i, i + columns));
  return lines;
}
