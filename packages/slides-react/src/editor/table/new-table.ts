// A new table on the slide, from the size grid or from a paste: how big it starts out, and where it goes.

import type { Text } from "@kasten-slides/wasm";

import { drawnTable } from "../../render/table-fit.ts";
import { table } from "../factory.ts";
import { insertPlaced } from "../insert-composite.ts";
import type { EditorSession } from "../session/session.ts";

/** How big a table starts out: this wide for each column and this tall for each row, within the slide. */
const COLUMN_WIDTH = 160;
const ROW_HEIGHT = 44;
const MARGIN = 64;
/** The least of a column, and of a row: one line of its words and the room round them. */
const LEAST = { w: 60, h: 40 };

/** The widest a column of words starts out, and what a letter of the theme's type is wide, as a share of its size. */
const WIDEST = 400;
const LETTER = 0.55;

/** How wide the columns start out for the words in them: as wide as the longest is on one line, within reason, and all of them within `most`. */
function widthsFor(texts: readonly (readonly Text[])[], points: number, most: number): number[] {
  const long = (text: Text): number => Math.max(0, ...text.paragraphs.map((paragraph) => paragraph.runs.reduce((sum, run) => sum + run.t.length, 0)));
  const widths = (texts[0] ?? []).map((_, c) => Math.min(Math.max(Math.ceil(Math.max(...texts.map((row) => (row[c] ? long(row[c]) : 0))) * points * (96 / 72) * LETTER) + 24, COLUMN_WIDTH), WIDEST));
  const sum = widths.reduce((all, width) => all + width, 0);
  return sum > most ? widths.map((width) => (width * most) / sum) : widths;
}

/** Puts a table in an empty slot or the free place, or where the pointer was (`at`), with these words in it. One step of undo. Answers its id. */
export function insertTable(session: EditorSession, rows: number, columns: number, { cells: texts, at }: { cells?: readonly (readonly Text[])[]; at?: { x: number; y: number } | undefined } = {}): string | undefined {
  const slide = session.deck.size;
  const most = slide.w - 2 * MARGIN;
  const widths = texts ? widthsFor(texts, session.deck.theme.textStyles.body?.size ?? 20, most) : null;
  const w = widths ? widths.reduce((sum, width) => sum + width, 0) : Math.min(most, columns * COLUMN_WIDTH);
  let h = Math.min(slide.h - 2 * MARGIN, rows * ROW_HEIGHT);
  const element = table(rows, columns, { x: 0, y: 0, w, h });
  if (texts && widths && element.type === "table") {
    element.rows.forEach((row, r) => row.cells.forEach((cell, c) => (cell.text = texts[r]?.[c] ?? cell.text)));
    element.columns = widths;
    // The rows are as tall as their words need, and the box as tall as the rows.
    const least = h / rows;
    const drawn = drawnTable(session.deck.theme, element, w, 1).rows.map((need) => Math.max(need, least));
    element.rows.forEach((row, r) => (row.height = drawn[r] ?? row.height));
    h = drawn.reduce((sum, height) => sum + height, 0);
  }
  return insertPlaced(session, element, { w, h }, { slots: "block", fit: "wide", least: { w: columns * LEAST.w, h: rows * LEAST.h }, at });
}
