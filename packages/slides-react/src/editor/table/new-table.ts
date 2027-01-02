// A new table on the slide, from the window "Insert a table" or from a paste: how big it starts out, and where it goes.

import type { Element, Text } from "@kasten-slides/wasm";

import { drawnTable } from "../../render/table-fit.ts";
import { table } from "../factory.ts";
import { insertPlaced } from "../insert-composite.ts";
import type { PlaceHow } from "../placement.ts";
import type { EditorSession } from "../session/session.ts";

type TableEl = Extract<Element, { type: "table" }>;

/** How big a table starts out: this wide for each column and this tall for each row, within the slide. */
const COLUMN_WIDTH = 160;
const ROW_HEIGHT = 44;
const MARGIN = 64;
/** The least of a column, and of a row: one line of its words and the room round them. */
const LEAST = { w: 60, h: 40 };

/** The widest a column of words starts out, and what a letter of the theme's type is wide, as a share of its size. */
const WIDEST = 400;
const LETTER = 0.55;

const total = (lengths: readonly number[]): number => lengths.reduce((sum, length) => sum + length, 0);

/** How wide the columns start out for the words in them: as wide as the longest is on one line, within reason, and all of them within `most`. */
function widthsFor(texts: readonly (readonly Text[])[], points: number, most: number): number[] {
  const long = (text: Text): number => Math.max(0, ...text.paragraphs.map((paragraph) => paragraph.runs.reduce((sum, run) => sum + run.t.length, 0)));
  const widths = (texts[0] ?? []).map((_, c) => Math.min(Math.max(Math.ceil(Math.max(...texts.map((row) => (row[c] ? long(row[c]) : 0))) * points * (96 / 72) * LETTER) + 24, COLUMN_WIDTH), WIDEST));
  const sum = total(widths);
  return sum > most ? widths.map((width) => (width * most) / sum) : widths;
}

/** How big a table of so many rows and columns starts out on a slide of this size. */
export const startSize = (slide: { w: number; h: number }, rows: number, columns: number): { w: number; h: number } => ({ w: Math.min(slide.w - 2 * MARGIN, columns * COLUMN_WIDTH), h: Math.min(slide.h - 2 * MARGIN, rows * ROW_HEIGHT) });

/** How a table goes on a slide: in a slot for such things, as wide as that, and never smaller than its words can be read. */
export const tableHow = (rows: number, columns: number): PlaceHow => ({ slots: "block", fit: "wide", least: { w: columns * LEAST.w, h: rows * LEAST.h } });

/** The table with its columns as wide as their words need and its rows as tall, and how big that makes it on a slide of this deck. */
export function fittedTable(session: EditorSession, element: TableEl): { element: TableEl; size: { w: number; h: number } } {
  const { theme, size } = session.deck;
  const least = startSize(size, element.rows.length, element.columns.length).h / element.rows.length;
  const columns = widthsFor(element.rows.map((row) => row.cells.map((cell) => cell.text)), theme.textStyles.body?.size ?? 20, size.w - 2 * MARGIN);
  const w = total(columns);
  const wide = { ...element, columns, rows: element.rows.map((row) => ({ ...row, height: least })) };
  const heights = drawnTable(theme, wide, w, 1).rows.map((need) => Math.max(need, least));
  return { element: { ...wide, rows: wide.rows.map((row, r) => ({ ...row, height: heights[r] ?? least })) }, size: { w, h: total(heights) } };
}

/** Puts a table with these words in an empty slot or the free place, or where the pointer was (`at`). One step of undo. Answers its id. */
export function insertTable(session: EditorSession, cells: readonly (readonly Text[])[], at?: { x: number; y: number }): string | undefined {
  const [rows, columns] = [cells.length, cells[0]?.length ?? 0];
  const empty = table(rows, columns, { x: 0, y: 0, ...startSize(session.deck.size, rows, columns) }) as TableEl;
  empty.rows.forEach((row, r) => row.cells.forEach((cell, c) => (cell.text = cells[r]?.[c] ?? cell.text)));
  const { element, size } = fittedTable(session, empty);
  return insertPlaced(session, element, size, { ...tableHow(rows, columns), at });
}
