// A new table on the slide, from the size grid or from a paste: how big it starts out, and where it goes.

import type { Element, Text } from "@kasten-slides/wasm";

import { table } from "../factory.ts";
import { insertPlaced } from "../insert-composite.ts";
import type { EditorSession } from "../session/session.ts";

/** How big a table starts out: this wide for each column and this tall for each row, within the slide. */
const COLUMN_WIDTH = 160;
const ROW_HEIGHT = 44;
const MARGIN = 64;
/** The least of a column, and of a row: one line of its words and the room round them. */
const LEAST = { w: 60, h: 40 };

/** Puts a table in an empty slot or the free place, or where the pointer was (`at`), with these words in it. Answers its id. */
export function insertTable(session: EditorSession, rows: number, columns: number, { cells, at }: { cells?: readonly (readonly Text[])[]; at?: { x: number; y: number } | undefined } = {}): string | undefined {
  const slide = session.deck.size;
  const w = Math.min(slide.w - 2 * MARGIN, columns * COLUMN_WIDTH);
  const h = Math.min(slide.h - 2 * MARGIN, rows * ROW_HEIGHT);
  const empty = table(rows, columns, { x: 0, y: 0, w, h }) as Extract<Element, { type: "table" }>;
  const made = cells ? { ...empty, rows: empty.rows.map((row, r) => ({ ...row, cells: row.cells.map((cell, c) => ({ ...cell, text: cells[r]?.[c] ?? cell.text })) })) } : empty;
  return insertPlaced(session, made, { w, h }, { slots: "block", fit: "wide", least: { w: columns * LEAST.w, h: rows * LEAST.h }, at });
}
