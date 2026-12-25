// The numbers of a chart as cells of a spreadsheet: row 0 holds the names of the series, column 0 the names of the rows, and the last row
// and column are empty edges that become real when something is put in them. Every function gives a new table.

import { type ChartTable, MOST_CATEGORIES, MOST_SERIES, addCategory, addSeries, leftOutWords, setCategory, setSeriesName, setValue, typedNumber } from "../panels/format/composites/chart-data.ts";

export interface Cell {
  row: number;
  col: number;
}

/** What a cell holds. The corner holds nothing. In a chart of points the first column is where they are, so it is numbers too. */
export type CellKind = "corner" | "word" | "number";

export function kindOf({ row, col }: Cell, points: boolean): CellKind {
  if (row === 0) return col === 0 ? "corner" : "word";
  return col === 0 && !points ? "word" : "number";
}

export const keyOf = ({ row, col }: Cell): string => `${row},${col}`;

/** Whether the cell is one of the chart's, and not of the empty edge. */
export const isHeld = (table: ChartTable, { row, col }: Cell): boolean => row <= table.categories.length && col <= table.series.length;

/** The last cell there is, the empty edges included while there is room for more. */
export const lastCell = (table: ChartTable): Cell => ({ row: Math.max(table.categories.length, Math.min(table.categories.length + 1, MOST_CATEGORIES)), col: Math.max(table.series.length, Math.min(table.series.length + 1, MOST_SERIES)) });

/** The cell, or the nearest one there is. */
export function within(table: ChartTable, { row, col }: Cell): Cell {
  const last = lastCell(table);
  return { row: Math.min(Math.max(row, 0), last.row), col: Math.min(Math.max(col, 0), last.col) };
}

export function textAt(table: ChartTable, at: Cell): string {
  const { row, col } = at;
  if (!isHeld(table, at) || (row === 0 && col === 0)) return "";
  if (row === 0) return table.series[col - 1]?.name ?? "";
  if (col === 0) return table.categories[row - 1] ?? "";
  return String(table.series[col - 1]?.values[row - 1] ?? 0);
}

/** The table with rows and columns enough for the cell. */
function grown(table: ChartTable, { row, col }: Cell, points: boolean): ChartTable {
  let next = table;
  while (next.categories.length < row) next = addCategory(next, points);
  while (next.series.length < col) next = addSeries(next);
  return next;
}

/** The table with these words in the cell; null when the cell takes a number and they are none (nothing is made up in their place). */
export function putText(table: ChartTable, at: Cell, text: string, points: boolean): ChartTable | null {
  const kind = kindOf(at, points);
  const n = kind === "number" ? typedNumber(text) : null;
  if (kind === "corner" || (kind === "number" && n === null)) return null;
  const next = grown(table, at, points);
  if (at.row === 0) return setSeriesName(next, at.col - 1, text);
  if (at.col === 0) return setCategory(next, at.row - 1, n === null ? text : String(n));
  return setValue(next, at.col - 1, at.row - 1, n ?? 0);
}

/** The top left and the bottom right cell of a range, whichever way it was made. */
export const cornersOf = (a: Cell, b: Cell): [Cell, Cell] => [
  { row: Math.min(a.row, b.row), col: Math.min(a.col, b.col) },
  { row: Math.max(a.row, b.row), col: Math.max(a.col, b.col) },
];

/** The cells of a range that the chart holds. */
export function heldIn(table: ChartTable, a: Cell, b: Cell): Cell[] {
  const [from, to] = cornersOf(a, b);
  const cells: Cell[] = [];
  for (let row = from.row; row <= Math.min(to.row, table.categories.length); row++) for (let col = from.col; col <= Math.min(to.col, table.series.length); col++) cells.push({ row, col });
  return cells;
}

/** The range emptied: names to nothing, numbers to 0. */
export const cleared = (table: ChartTable, a: Cell, b: Cell, points: boolean): ChartTable =>
  heldIn(table, a, b).reduce((next, at) => putText(next, at, kindOf(at, points) === "number" ? "0" : "", points) ?? next, table);

export interface Pasted {
  table: ChartTable;
  /** The cells that take a number and were given something else, with what that was. */
  odd: { at: Cell; text: string }[];
  /** What there was no room for, in words; "" for nothing. */
  left: string;
}

const isWord = (cell: string | undefined): boolean => (cell ?? "").trim() !== "" && typedNumber(cell ?? "") === null;

/**
 * Where a paste goes: the picked cell, except that a whole table pasted at the first number brings its names with it, so a first row and a
 * first column of nothing but words go over the names.
 */
export function originOf(at: Cell, rows: readonly string[][]): Cell {
  const allWords = (cells: readonly (string | undefined)[]): boolean => cells.some(isWord) && cells.every((cell) => isWord(cell) || !cell?.trim());
  const headed = rows.length > 1 && allWords((rows[0] ?? []).slice(1));
  const named = (rows[0]?.length ?? 0) > 1 && allWords(rows.slice(headed ? 1 : 0).map((cells) => cells[0]));
  return { row: at.row === 1 && headed ? 0 : at.row, col: at.col === 1 && named ? 0 : at.col };
}

/** Rows of cells put in at a cell, the table growing as far as a chart goes. A blank number is 0; words where a number goes are given back in `odd`. */
export function pastedAt(table: ChartTable, picked: Cell, rows: readonly string[][], points: boolean): Pasted {
  const from = originOf(picked, rows);
  const odd: Pasted["odd"] = [];
  let next = table;
  let widest = 0;
  rows.forEach((cells, r) => {
    widest = Math.max(widest, cells.length);
    cells.forEach((cell, c) => {
      const at = { row: from.row + r, col: from.col + c };
      if (at.row > MOST_CATEGORIES || at.col > MOST_SERIES || kindOf(at, points) === "corner") return;
      const text = cell.trim();
      const put = putText(next, at, text === "" && kindOf(at, points) === "number" ? "0" : text, points);
      if (put === null) odd.push({ at, text });
      next = put ?? grown(next, at, points);
    });
  });
  return { table: next, odd, left: leftOutWords(from.row + rows.length - 1 - MOST_CATEGORIES, from.col + widest - 1 - MOST_SERIES) };
}
