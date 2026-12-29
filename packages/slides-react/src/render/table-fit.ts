// A table as it is drawn: laid out in its box with rows that have room for their words, as the engine
// works them out. Whatever is drawn over a table (its editor, its outlines, its handles) asks here too,
// so it stands on the same lines.

import { type TableEl, type Theme, tableFit } from "@kasten-slides/wasm";

import { type TableLayout, layoutTable } from "./table-layout.ts";

export interface DrawnTable extends TableLayout {
  /** Whether each column holds figures, which stand at its right. */
  figures: readonly boolean[];
}

const NONE: readonly boolean[] = [];

/** `table` in a box of `w` by `h`. Before the engine is loaded the rows share the height as the table says. */
export function drawnTable(theme: Theme, table: TableEl, w: number, h: number): DrawnTable {
  const fit = tableFit(theme, table, w, h);
  return { ...layoutTable(table, w, h, fit?.rows), figures: fit?.figures ?? NONE };
}
