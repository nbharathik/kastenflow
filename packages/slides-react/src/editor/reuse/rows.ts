// The rows of the results: two slides to a row, and for slides nobody searched for the name of each deck over its own. Only the rows in
// view are drawn, so their heights are known here.

import type { FoundSlide } from "./find.ts";

export const COLUMNS = 2;
/** A picture's box, the words under it and the gap to the next row; and a deck's name over its slides. */
export const THUMB = { w: 164, h: 93 } as const;
export const ROW = 146;
export const HEAD = 30;

export type Row = { top: number; height: number } & ({ head: string } | { first: number; slides: readonly FoundSlide[] });

/** The slides laid out in rows; `grouped` puts each deck's under its name. */
export function rowsOf(slides: readonly FoundSlide[], grouped: boolean): Row[] {
  const rows: Row[] = [];
  let top = 0;
  const push = (height: number, row: { head: string } | { first: number; slides: readonly FoundSlide[] }): void => {
    rows.push({ top, height, ...row });
    top += height;
  };
  for (let at = 0; at < slides.length; ) {
    const { deck } = slides[at]!;
    let end = slides.length;
    if (grouped) {
      if (slides[at - 1]?.deck !== deck) push(HEAD, { head: deck.info.title });
      end = at;
      while (slides[end]?.deck === deck) end += 1;
    }
    for (; at < end; at += COLUMNS) push(ROW, { first: at, slides: slides.slice(at, Math.min(at + COLUMNS, end)) });
    at = end;
  }
  return rows;
}

/** The slide an arrow goes to from the one at `at`: beside it, or the nearest one of the row over or under it. */
export function step(rows: readonly Row[], at: number, key: "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown"): number {
  const lines = rows.flatMap((row) => ("slides" in row ? [row] : []));
  const line = lines.findIndex((row) => at >= row.first && at < row.first + row.slides.length);
  if (line < 0) return 0;
  const last = lines[lines.length - 1]!;
  if (key === "ArrowLeft") return Math.max(at - 1, 0);
  if (key === "ArrowRight") return Math.min(at + 1, last.first + last.slides.length - 1);
  const to = lines[line + (key === "ArrowUp" ? -1 : 1)];
  return to ? to.first + Math.min(at - lines[line]!.first, to.slides.length - 1) : at;
}
