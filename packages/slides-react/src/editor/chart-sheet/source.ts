// A chart that takes its numbers from a table in a page, or from the pages that carry a tag. What it was made from is kept with it (the
// page, which table, which columns, and the table as it read then), so it can be compared with what is there now. Nothing here changes a
// chart by itself: a person asks, sees both, and says so.

import { type PageSource, pageFingerprint } from "@kasten-slides/wasm";

import type { SlidesHost } from "../host.ts";
import { type ChartTable, MOST_CATEGORIES, MOST_SERIES, leftOutWords, noNumberWords, numberOf, tablePatch, typedNumber } from "../panels/format/composites/chart-data.ts";
import { same } from "../panels/format/values.ts";
import type { Patch } from "../session/elements.ts";
import type { EditorSession } from "../session/session.ts";
import { tablesOfMarkdown } from "./clip.ts";
import type { SourceTable } from "./source-host.ts";
import { type ChartShape, shapePatch } from "../panels/format/composites/chart-shape.ts";
import { type ChartElement, isPoints, tableOf } from "./state.ts";

/** Where a table is: in a page, or made of the pages with a tag. */
export type TablePlace = { kind: "page"; page: string; id?: string | undefined; title: string; index: number } | { kind: "tag"; tag: string; view?: string | undefined };

export interface FoundTable {
  place: TablePlace;
  table: SourceTable;
}

/** Names that tell the columns apart: a blank one is called by its place, and a name used before gets a number. */
function uniqueNames(names: readonly string[]): string[] {
  const taken = new Set<string>();
  return names.map((name, i) => {
    const base = name.trim() || `Column ${i + 1}`;
    let made = base;
    for (let n = 2; taken.has(made); n++) made = `${base} (${n})`;
    taken.add(made);
    return made;
  });
}

/** A table with every row as wide as its names, and names that differ. */
export function tidied({ columns, rows }: SourceTable): SourceTable {
  const names = uniqueNames(columns);
  return { columns: names, rows: rows.map((row) => names.map((_, i) => (row[i] ?? "").replace(/\s+/g, " ").trim())) };
}

/** The tables of a page that have a row under their names. */
export const tablesIn = (markdown: string): SourceTable[] => tablesOfMarkdown(markdown).map(([columns = [], ...rows]) => tidied({ columns, rows }));

/** The columns to start with: the first names the rows, and every other that is mostly numbers is ticked. */
export function numberColumns({ columns, rows }: SourceTable): string[] {
  return columns
    .filter((_, i) => {
      const filled = i === 0 ? [] : rows.map((row) => row[i] ?? "").filter((cell) => cell !== "");
      return filled.length > 0 && filled.filter((cell) => typedNumber(cell) !== null).length * 2 >= filled.length;
    })
    .slice(0, MOST_SERIES);
}

/** The columns named, in that order; null when one of them is not there. */
function pickColumns(table: SourceTable, columns: readonly string[]): SourceTable | null {
  const at = columns.map((name) => table.columns.indexOf(name));
  if (columns.length < 2 || at.includes(-1)) return null;
  return { columns: [...columns], rows: table.rows.map((row) => at.map((i) => row[i] ?? "")) };
}

export interface MadeTable {
  table: ChartTable;
  /** What was left out, and what was no number, in words. */
  note: string;
}

/** The chart's table from rows of words. A column keeps the colour and the kind of the one of its name, else of the one in its place. */
export function chartFrom({ columns, rows }: SourceTable, keep: ChartTable, points: boolean): MadeTable {
  const kept = rows.slice(0, MOST_CATEGORIES);
  const names = columns.slice(1, MOST_SERIES + 1);
  let blanks = 0;
  const series = names.map((name, j) => {
    const like = keep.series.find((s) => s.name === name) ?? keep.series[j];
    const values = kept.map((row) => {
      const n = typedNumber(row[j + 1] ?? "");
      if (n === null) blanks++;
      return n ?? 0;
    });
    return { name, values, ...(like?.color ? { color: like.color } : {}), ...(like?.mark ? { mark: like.mark } : {}) };
  });
  const categories = kept.map((row, i) => (points ? String(numberOf(row[0] ?? "") ?? i) : (row[0] ?? "")));
  return { table: { categories, series }, note: [leftOutWords(rows.length - MOST_CATEGORIES, columns.length - 1 - MOST_SERIES), noNumberWords(blanks)].filter(Boolean).join(" ") };
}

// ---- the table as the chart keeps it

const escaped = (cell: string): string => cell.replace(/\\/g, "\\\\").replace(/\|/g, "\\|");

/** The table as Markdown, kept with the chart. */
export function markdownOf({ columns, rows }: SourceTable): string {
  const line = (cells: readonly string[]): string => `| ${cells.map(escaped).join(" | ")} |`;
  return [line(columns), line(columns.map(() => "---")), ...rows.map(line)].join("\n");
}

/** The table in what `markdownOf` wrote, exactly: not read as a page is, where a star in a name would be a mark. */
export function readKept(markdown: string): SourceTable | null {
  const rows = markdown.split("\n").map((line) => {
    const cells = [""];
    for (let i = 0; i < line.length; i++) {
      const char = line[i] as string;
      if (char === "\\" && i + 1 < line.length) cells.push(`${cells.pop() ?? ""}${line[++i]}`);
      else if (char === "|") cells.push("");
      else cells.push(`${cells.pop() ?? ""}${char}`);
    }
    return cells.slice(1, -1).map((cell) => cell.trim());
  });
  const [columns, , ...under] = rows;
  return columns && columns.length > 1 ? { columns, rows: under } : null;
}

// ---- a chart and its table

/** Whether the chart takes its numbers from a table. */
export const followsTable = (chart: ChartElement | null): chart is ChartElement & { source: PageSource } => chart?.source?.kind === "table";

/** Where the numbers come from, as a person says it. */
export const placeName = (source: PageSource): string => (source.view ? `the chart “${source.view}” of #${source.tag}` : source.tag ? `pages tagged #${source.tag}` : (source.title ?? source.page));

/** The columns the chart takes: a chart view's are all its own, whatever they are now. */
export const columnsOf = (source: PageSource, table: SourceTable): readonly string[] => (source.view ? table.columns : (source.columns ?? []));

/** What the chart would keep of its table as it reads now, to hold against what it has kept; null when a column is gone. */
export function keptOf(source: PageSource, table: SourceTable): string | null {
  const picked = pickColumns(table, columnsOf(source, table));
  return picked && markdownOf(picked);
}

/** The patch of what the chart was made from. Every field is named, so nothing is left of a source it had before. */
function sourcePatch({ place, table }: FoundTable, columns: readonly string[]): Patch {
  const markdown = markdownOf(pickColumns(table, columns) ?? table);
  const from = place.kind === "page" ? { page: place.page, id: place.id ?? null, title: place.title, table: place.index, tag: null, view: null } : { page: "", id: null, title: `#${place.tag}`, table: null, tag: place.tag, view: place.view ?? null };
  return { source: { ...from, kind: "table", columns: [...columns], hash: pageFingerprint(markdown), markdown, icon: null, section: null, sync: null, made: null, diagram: null } };
}

/** Gives the chart the numbers of these columns of a table, and notes where they are from: one step of undo. Answers what was left out, or null when it could not be done. */
export function takeFrom(session: EditorSession, chart: ChartElement, found: FoundTable, columns: readonly string[]): string | null {
  const picked = pickColumns(found.table, columns);
  if (!picked || picked.rows.length === 0) return null;
  const { table, note } = chartFrom(picked, tableOf(chart), isPoints(chart));
  session.elements.patch({ ...tablePatch(chart, table), ...sourcePatch(found, columns) }, [chart.id]);
  return note;
}

/** A new chart drawn as `shape` from every column of a table, that remembers where the table is. */
export function newChartFrom(found: FoundTable, shape: ChartShape, box: { x: number; y: number; w: number; h: number }): ChartElement | null {
  const table = tidied(found.table);
  if (table.columns.length < 2 || table.rows.length === 0) return null;
  const plain = { type: "chart", id: "", ...box, kind: "bar", categories: [], series: [] } as unknown as ChartElement;
  const made = chartFrom(table, { categories: [], series: [] }, false).table;
  const { source } = sourcePatch({ place: found.place, table }, table.columns) as { source: Record<string, unknown> };
  const { id: _id, ...chart } = { ...plain, ...made, ...shapePatch(plain, shape), source: Object.fromEntries(Object.entries(source).filter(([, value]) => value !== null)) };
  return chart as unknown as ChartElement;
}

/** Lets the chart go its own way: its numbers stay. */
export const unlink = (session: EditorSession, chart: ChartElement): void => session.elements.patch({ source: null }, [chart.id]);

export type ReadAgain = { ok: true; found: FoundTable } | { ok: false; why: string };

/** The page a chart's table is in, found by its stable name when it was moved. */
async function pageNow(host: SlidesHost, source: PageSource) {
  const there = await host.readPage?.(source.page);
  if (there || !source.id || !host.listPages) return there;
  const moved = (await host.listPages()).find((page) => page.id === source.id);
  return moved ? host.readPage?.(moved.path) : undefined;
}

/** The table a chart was made from, as it reads now, or plain words that say what is missing. */
export async function readAgain(host: SlidesHost, source: PageSource): Promise<ReadAgain> {
  const columns = source.columns ?? [];
  const no = (why: string): ReadAgain => ({ ok: false, why });
  const missing = (table: SourceTable): string => {
    const gone = columns.filter((name) => !table.columns.includes(name));
    return gone.length === 1 ? `The column “${gone[0]}” is not in the table any more.` : `These columns are not in the table any more: ${gone.map((name) => `“${name}”`).join(", ")}.`;
  };
  if (source.tag && source.view) {
    if (!host.chartTags?.readView) return no("The views of a tag cannot be read here.");
    const read = await host.chartTags.readView(source.tag, source.view);
    if (!read) return no(`#${source.tag} has no chart “${source.view}” any more.`);
    const table = tidied(read);
    return table.rows.length > 0 && table.columns.length > 1 ? { ok: true, found: { place: { kind: "tag", tag: source.tag, view: source.view }, table } } : no(`The chart “${source.view}” has nothing to draw now.`);
  }
  if (source.tag) {
    if (!host.chartTags) return no("Pages with a tag cannot be read here.");
    const read = await host.chartTags.read(source.tag);
    if (!read || read.rows.length === 0) return no(`No page has the tag #${source.tag} any more.`);
    const table = tidied(read);
    return pickColumns(table, columns) ? { ok: true, found: { place: { kind: "tag", tag: source.tag }, table } } : no(missing(table));
  }
  if (!host.readPage) return no("Pages cannot be read here.");
  const name = source.title ?? source.page;
  const page = await pageNow(host, source);
  if (!page) return no(`The page “${name}” cannot be found.`);
  const tables = tablesIn(page.markdown);
  if (tables.length === 0) return no(`The page “${name}” has no table any more.`);
  // A table that came or went above it moves it: the one that still reads as it did, else the one in its place, else the first with its columns.
  const fitting = tables.map((table, index) => ({ table, index, picked: pickColumns(table, columns) })).filter((each) => each.picked !== null);
  const at = source.table ?? 0;
  const chosen = fitting.find((each) => each.picked && pageFingerprint(markdownOf(each.picked)) === source.hash) ?? fitting.find((each) => each.index === at) ?? fitting[0];
  if (!chosen) return no(tables[at] ? missing(tables[at]) : `The table is not in “${name}” any more.`);
  if (chosen.table.rows.length === 0) return no(`The table in “${name}” has no rows now.`);
  return { ok: true, found: { place: { kind: "page", page: page.path, ...(page.id ? { id: page.id } : {}), title: page.title, index: chosen.index }, table: chosen.table } };
}

/** The numbers and names of two tables are the same, whatever their colours. */
export const sameNumbers = (a: ChartTable, b: ChartTable): boolean => same(a.categories, b.categories) && same(a.series.map((s) => [s.name, s.values]), b.series.map((s) => [s.name, s.values]));

export interface ChartChanges {
  was: ChartTable;
  now: ChartTable;
  /** What the new table leaves out, in words. */
  note: string;
  /** The numbers on the slide are not the ones the table had: somebody changed them there. */
  byHand: boolean;
}

/** The chart beside its table as it reads now. */
export function changesOf(chart: ChartElement & { source: PageSource }, found: FoundTable): ChartChanges {
  const was = tableOf(chart);
  const columns = columnsOf(chart.source, found.table);
  const picked = pickColumns(found.table, columns) ?? found.table;
  const { table: now, note } = chartFrom(picked, was, isPoints(chart));
  const kept = readKept(chart.source.markdown ?? "");
  return { was, now, note, byHand: kept !== null && !sameNumbers(was, chartFrom(kept, was, isPoints(chart)).table) };
}

/** A table as rows of words, its names in the first row and column. */
export const wordsOf = (table: ChartTable): string[][] => [["", ...table.series.map((s) => s.name)], ...table.categories.map((name, i) => [name, ...table.series.map((s) => String(s.values[i] ?? 0))])];

/** Names with how often each came before, so that two rows of one name are told apart. */
function counted(names: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return names.map((name) => {
    const n = seen.get(name) ?? 0;
    seen.set(name, n + 1);
    return `${n} ${name}`;
  });
}

/** The cells of `rows` (as "row,col") that `others` does not have the same: rows and columns are matched by their names, so one put in above moves nothing. */
export function differing(rows: readonly string[][], others: readonly string[][]): Set<string> {
  const lines = counted(others.map((row) => row[0] ?? ""));
  const columns = counted(others[0] ?? []);
  const out = new Set<string>();
  const mine = counted(rows[0] ?? []);
  counted(rows.map((row) => row[0] ?? "")).forEach((name, r) => {
    const line = others[lines.indexOf(name)];
    rows[r]?.forEach((cell, c) => {
      const at = columns.indexOf(mine[c] ?? "");
      if (!line || at < 0 || line[at] !== cell) out.add(`${r},${c}`);
    });
  });
  return out;
}

