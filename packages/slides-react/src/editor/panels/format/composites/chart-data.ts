// The table of numbers behind a chart, and the changes the data editor makes to it. Each function gives a new table and leaves
// the one it was given alone, so the panel can write the whole of it back as one patch (one step of undo).

import type { ChartSeries } from "@kasten-slides/wasm";

import type { Patch } from "../../../session/elements.ts";
import { json } from "../values.ts";
import { type ChartElement, shapeOf } from "./chart-shape.ts";

export interface ChartTable {
  /** The name of each row: a bar group, a point on the line, a slice. */
  categories: string[];
  /** A name and a number for each category. */
  series: ChartSeries[];
}

/** The most rows and columns a pasted table makes: more would not be read from a slide. */
export const MOST_CATEGORIES = 40;
export const MOST_SERIES = 8;

/** Every series has a number for each category: short ones are padded with zeros, long ones cut. */
export function fit(table: ChartTable): ChartTable {
  const n = table.categories.length;
  return { categories: table.categories, series: table.series.map((s) => ({ ...s, values: Array.from({ length: n }, (_, i) => s.values[i] ?? 0) })) };
}

/** One more row: a category to name, or a point one step past the last. */
export const addCategory = (table: ChartTable, points = false): ChartTable =>
  fit({ categories: [...table.categories, points ? String((numberOf(table.categories.at(-1) ?? "") ?? -1) + 1) : `Category ${table.categories.length + 1}`], series: table.series.map((s) => ({ ...s, values: [...s.values, 0] })) });

/** A new row before the row `at`: a category to name, or a point halfway between its neighbours. */
export function insertCategory(table: ChartTable, at: number, points = false): ChartTable {
  if (at >= table.categories.length) return addCategory(table, points);
  const next = numberOf(table.categories[at] ?? "") ?? at;
  const last = numberOf(table.categories[at - 1] ?? "") ?? next - 1;
  const place = (last + next) / 2;
  const into = <T>(list: readonly T[], item: T): T[] => [...list.slice(0, at), item, ...list.slice(at)];
  return {
    categories: into(table.categories, points ? String(place) : `Category ${table.categories.length + 1}`),
    series: fit(table).series.map((s) => ({ ...s, values: into(s.values, 0), ...(s.x?.length ? { x: into(s.x, place) } : {}) })),
  };
}

export const removeCategory = (table: ChartTable, at: number): ChartTable => ({
  categories: table.categories.filter((_, i) => i !== at),
  series: table.series.map((s) => ({ ...s, values: s.values.filter((_, i) => i !== at), ...(s.x?.length ? { x: s.x.filter((_, i) => i !== at) } : {}) })),
});

/**
 * The table of a chart of points as the grid shows it: the first column is where each point is along the bottom, not a name. A chart whose
 * series are each in other places shows those of the first.
 */
export function withPlaces(table: ChartTable): ChartTable {
  const places = table.series[0]?.x ?? [];
  const names = table.categories.map((name, i) => String(places[i] ?? numberOf(name) ?? i));
  return { categories: names, series: table.series };
}

const isPoints = (chart: ChartElement): boolean => shapeOf(chart) === "scatter";

/** The patch that puts the table in the chart. In a chart of points the first column is where they are; where a series has places of its own, only the rows that changed move. */
export function tablePatch(chart: ChartElement, table: ChartTable): Patch {
  if (!isPoints(chart)) return { categories: json(table.categories), series: json(table.series) };
  const before = withPlaces({ categories: chart.categories ?? [], series: chart.series }).categories;
  const alike = before.length === table.categories.length;
  // A row keeps the places of its points while its name is still the place it had, also when rows came or went above it.
  const unmoved = (name: string, i: number): boolean => String(table.series[0]?.x?.[i]) === name || (alike && name === before[i]);
  const series = table.series.map((s) => ({ ...s, x: table.categories.map((name, i) => (s.x?.[i] !== undefined && unmoved(name, i) ? s.x[i] : (numberOf(name) ?? s.x?.[i] ?? i))) }));
  return { categories: json(table.categories), series: json(series) };
}

/** What a chart gets when it becomes one of points: the numbers its rows are named by (years, sizes) are where the points are. */
export function placesPatch(chart: ChartElement): Patch {
  const names = (chart.categories ?? []).map((name) => numberOf(name));
  if (names.length === 0 || names.some((n) => n === null) || chart.series.some((s) => s.x?.length)) return {};
  return { series: json(chart.series.map(({ mark: _, ...s }) => ({ ...s, x: names }))) };
}

export const addSeries = (table: ChartTable): ChartTable => ({
  categories: table.categories,
  series: [...table.series, { name: `Series ${table.series.length + 1}`, values: table.categories.map(() => 0) }],
});

/** A new column of zeros before the column `at`. */
export function insertSeries(table: ChartTable, at: number): ChartTable {
  const more = addSeries(table);
  const fresh = more.series[more.series.length - 1] as ChartSeries;
  return { categories: table.categories, series: [...table.series.slice(0, at), fresh, ...table.series.slice(at)] };
}

/** The column in another colour; null gives it the theme's colour for its place again. */
export const setSeriesColor = (table: ChartTable, at: number, color: string | null): ChartTable => ({
  categories: table.categories,
  series: table.series.map((s, i) => {
    if (i !== at) return s;
    const { color: _, ...rest } = s;
    return color === null ? rest : { ...rest, color };
  }),
});

export const removeSeries = (table: ChartTable, at: number): ChartTable => ({ categories: table.categories, series: table.series.filter((_, i) => i !== at) });

export const setCategory = (table: ChartTable, at: number, name: string): ChartTable => ({ categories: table.categories.map((c, i) => (i === at ? name : c)), series: table.series });

export const setSeriesName = (table: ChartTable, at: number, name: string): ChartTable => ({ categories: table.categories, series: table.series.map((s, i) => (i === at ? { ...s, name } : s)) });

export const setValue = (table: ChartTable, series: number, category: number, value: number): ChartTable =>
  fit({ categories: table.categories, series: table.series.map((s, i) => (i === series ? { ...s, values: s.values.map((v, c) => (c === category ? value : v)) } : s)) });

/** One line of text as cells: split at the delimiter, a cell in double quotes may hold the delimiter and a doubled quote stands for one. */
function cellsOf(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i] as string;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) {
      cells.push(cell);
      cell = "";
    } else cell += ch;
  }
  cells.push(cell);
  return cells;
}

/** Text from a spreadsheet (tab-separated) or a CSV file (commas, or semicolons) as rows of cells. Blank lines at the end are dropped. */
export function splitRows(text: string): { rows: string[][]; delimiter: string } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length > 0 && (lines[lines.length - 1] as string).trim() === "") lines.pop();
  // A tab wins (a spreadsheet); a semicolon comes before a comma, since a file with decimal commas separates with semicolons. What is
  // inside quotes does not count.
  const bare = lines.map((l) => l.replace(/"(?:[^"]|"")*"/g, ""));
  const delimiter = bare.some((l) => l.includes("\t")) ? "\t" : bare.some((l) => l.includes(";")) ? ";" : bare.some((l) => l.includes(",")) ? "," : "\t";
  return { rows: lines.map((l) => cellsOf(l, delimiter)), delimiter };
}

/** A number as a spreadsheet writes it ("1,234", "12%", "$5"); null for anything that is not one. */
export function numberOf(cell: string, delimiter = "\t"): number | null {
  let s = cell.trim().replace(/[%$€£\s]/g, "");
  // Commas are thousands in a spreadsheet's text, and the decimal point in a CSV written with semicolons.
  if (delimiter === "\t") s = s.replace(/,/g, "");
  else if (delimiter === ";") s = s.replace(",", ".");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/**
 * A number as a person types it, or as a cell of a table holds it: "1,234" and "1.234,5" with their thousands, "2,5" with a decimal comma,
 * "12%", "$5". Null for anything else, a number that is only half typed ("-", "1e") included.
 */
export function typedNumber(text: string): number | null {
  let s = text.replace(/[%$€£\s]/g, "").replace(/\u2212/g, "-");
  if (/^[-+]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) s = s.replace(/,/g, "");
  else if (/^[-+]?\d{1,3}(\.\d{3})+,\d*$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^[-+]?\d*,\d+$/.test(s)) s = s.replace(",", ".");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** The rows of pasted text, and above them the names of the series when its first row is those. */
function readRows(text: string): { head: string[] | null; rows: string[][]; delimiter: string } {
  const { rows: all, delimiter } = splitRows(text);
  const [head, under] = all;
  // A first row of words (or of years, which are numbers but name a series) is the names of the series, unless the row under it reads the same way.
  const named = (row: string[]) => row.slice(1).every((cell) => numberOf(cell, delimiter) === null || /^\s*(19|20)\d\d\s*$/.test(cell));
  const header = head !== undefined && under !== undefined && head.length > 1 && named(head) && !(under.length > 1 && named(under));
  return { head: header ? head : null, rows: header ? all.slice(1) : all, delimiter };
}

const widest = (rows: readonly string[][]): number => rows.reduce((most, row) => Math.max(most, row.length), 0);

/** That so many rows and columns had no room in a chart, in words; "" when all of them had. */
export function leftOutWords(rows: number, columns: number): string {
  const over = [
    { count: rows, of: "row" },
    { count: columns, of: "column" },
  ].filter(({ count }) => count > 0);
  if (over.length === 0) return "";
  return `A chart holds ${MOST_CATEGORIES} rows and ${MOST_SERIES} columns of numbers. The rest was left out: ${over.map(({ count, of }) => `${count} ${of}${count === 1 ? "" : "s"}`).join(" and ")}.`;
}

/** What of the table in pasted text a chart has no room for, in words; "" when all of it goes in. */
export function leftOut(text: string): string {
  const { rows } = readRows(text);
  return leftOutWords(rows.length - MOST_CATEGORIES, widest(rows) - 1 - MOST_SERIES);
}

/** That so many cells hold no number and are drawn as 0, in words; "" for none. */
export const noNumberWords = (count: number): string => (count === 0 ? "" : count === 1 ? "1 cell holds no number and stands as 0." : `${count} cells hold no number and stand as 0.`);

/** How many cells of the table in pasted text have something in them that is not a number, where a number goes. */
export function notNumbers(text: string): number {
  const { rows, delimiter } = readRows(text);
  return rows.slice(0, MOST_CATEGORIES).reduce((sum, row) => sum + row.slice(1, MOST_SERIES + 1).filter((cell) => cell.trim() !== "" && numberOf(cell, delimiter) === null).length, 0);
}

/**
 * The table in pasted text: the first column names the categories, the others are series of numbers. A first row of words is the
 * names of the series. `keep` is the table so far: the colour of a series stays with its place. Null when the text holds no table.
 */
export function tableFromText(text: string, keep?: ChartTable): ChartTable | null {
  const { head, rows: all, delimiter } = readRows(text);
  const rows = all.slice(0, MOST_CATEGORIES);
  const width = Math.min(widest(rows), MOST_SERIES + 1);
  if (rows.length === 0) return null;
  // One column: the numbers alone, numbered 1, 2, 3.
  if (width === 1) {
    const values = rows.map((r) => numberOf(r[0] ?? "", delimiter));
    if (values.some((v) => v === null)) return null;
    return { categories: rows.map((_, i) => String(i + 1)), series: [{ name: "Series 1", values: values as number[], ...colourAt(keep, 0) }] };
  }
  const categories = rows.map((r, i) => (r[0] ?? "").trim() || String(i + 1));
  const series: ChartSeries[] = Array.from({ length: width - 1 }, (_, j) => ({
    name: (head?.[j + 1] ?? "").trim() || `Series ${j + 1}`,
    values: rows.map((r) => numberOf(r[j + 1] ?? "", delimiter) ?? 0),
    ...colourAt(keep, j),
  }));
  return { categories, series };
}

const colourAt = (keep: ChartTable | undefined, at: number): { color?: string } => {
  const color = keep?.series[at]?.color;
  return color ? { color } : {};
};
