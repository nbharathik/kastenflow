// The rows of a table, wherever they come from: its own lines, a table of the
// page, or what a question found. Pure.

import { isDay, nearDay, readableDate, shortDay, stampDay } from "../../../lib/dates";
import { withoutDay } from "../../../lib/repeat";
import type { NoteMeta } from "../../../lib/vault/types";
import type { ListedTask } from "../../dashboard/task-rows";
import { valueOf } from "../../tags/model";
import { titleOf } from "../../workspace/names";
import { slug } from "../model/names";
import { cellValue, withCalcs } from "../model/rows";
import { all, cells, cellsLine } from "../model/table";
import type { Env } from "../model/sums";
import type { Part, Value } from "../model/types";
import { taken } from "./numbers";
import { keyIn } from "./query";

export interface Cell {
  text: string;
  /** What sums and the order go by. */
  value: Value;
  /** Why a worked-out cell has no value. */
  problem?: string;
}

export interface Row {
  /** Its place among the rows as they are written. */
  at: number;
  cells: Cell[];
  /** The page it opens, and the column whose words open it. */
  path?: string;
}

export interface Column {
  name: string;
  slug: string;
  /** Worked out from the others, never typed in. */
  calc: boolean;
  numbers: boolean;
}

export interface Rows {
  columns: Column[];
  rows: Row[];
  /** The column whose cells open the row's page. */
  opens: number;
}

const cellOf = (text: string): Cell => ({ text, value: cellValue(text) });

export interface Plain {
  columns: readonly string[];
  rows: readonly (readonly Cell[])[];
  paths?: readonly string[];
  opens?: number;
}

/** Whether a part has rows of its own (or is a table to be filled in). */
export const hasRows = (part: Part): boolean => part.settings.some((s) => s.key === "row");

/** The rows written in the part itself. */
export function ownRows(part: Part): Plain {
  const rows = all(part, "row").map(cells);
  const named = all(part, "columns").flatMap(cells);
  const width = Math.max(named.length, ...rows.map((r) => r.length));
  return {
    columns: Array.from({ length: width }, (_, i) => named[i] ?? ""),
    rows: rows.map((row) => Array.from({ length: width }, (_, i) => cellOf(row[i] ?? ""))),
  };
}

export const plainRows = (columns: readonly string[], rows: readonly (readonly string[])[]): Plain => ({ columns, rows: rows.map((row) => row.map(cellOf)) });

/** The row lines with one cell of one row changed: every other line stays as it was written. */
export function withCell(lines: readonly string[], row: number, column: number, text: string): string[] {
  return lines.map((line, at) => {
    if (at !== row) return line;
    const now = cells(line);
    while (now.length <= column) now.push("");
    now[column] = text;
    return cellsLine(now);
  });
}

const words = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return value.map(words).filter(Boolean).join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return typeof value === "string" && stampDay(value) ? readableDate(value) : String(value);
};
const property = (value: unknown): Cell => ({ text: words(value), value: typeof value === "number" || typeof value === "string" ? cellValue(String(value)) : words(value) || null });

const asked = (part: Part) => all(part, "columns").flatMap(cells).filter((c) => c.trim());

/** A property of a page or one of its own facts, for a column called `name`. */
function field(note: NoteMeta | undefined, name: string, today: string, projects: ReadonlyMap<string | null, string>): Cell {
  if (!note) return cellOf("");
  const key = keyIn([note], name.trim());
  if (slug(name) === "updated" || slug(name) === "changed") {
    const at = note.updated ?? note.modified;
    return { text: stampDay(at) && nearDay(stampDayKey(at), today), value: stampDayKey(at) };
  }
  if (key === "project") return cellOf(projects.get(note.project) ?? note.project ?? "");
  if (key === "tags") return { text: note.tags.map((t) => `#${t}`).join(" "), value: note.tags.join(", ") || null };
  return property(valueOf(note, key));
}

const pad = (n: number) => String(n).padStart(2, "0");
/** The day of a stamp as YYYY-MM-DD, which puts days in order as text. */
function stampDayKey(at: string | number): string {
  if (typeof at === "string") return at.slice(0, 10);
  const date = new Date(at);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const projectNames = (notes: readonly NoteMeta[]) => new Map(notes.filter((n) => n.kind === "project").map((n) => [n.project, n.title]));

export function rowsOfPages(part: Part, pages: readonly NoteMeta[], notes: readonly NoteMeta[], today: string, where: readonly string[]): Plain {
  const wanted = asked(part);
  const names = wanted.length > 0 ? wanted : ["Title", "Updated", ...new Set(where.map((k) => k.charAt(0).toUpperCase() + k.slice(1)))];
  const projects = projectNames(notes);
  const opens = Math.max(0, names.findIndex((n) => ["title", "page", "name"].includes(slug(n))));
  return {
    columns: names,
    opens,
    paths: pages.map((n) => n.path),
    rows: pages.map((note) => names.map((name) => (["title", "page", "name"].includes(slug(name)) && note.props[keyIn([note], name)] === undefined ? { text: titleOf(note), value: titleOf(note) } : field(note, name, today, projects)))),
  };
}

export function rowsOfTasks(part: Part, tasks: readonly ListedTask[], notes: readonly NoteMeta[], today: string): Plain {
  const wanted = asked(part);
  const names = wanted.length > 0 ? wanted : ["To-do", "Page", "Day"];
  const projects = projectNames(notes);
  const at = new Map(notes.map((n) => [n.path, n]));
  const kinds = names.map((name) => slug(name));
  const page = kinds.findIndex((k) => k === "page");
  return {
    columns: names,
    opens: page >= 0 ? page : 0,
    paths: tasks.map((t) => t.path),
    rows: tasks.map((task) =>
      names.map((name, i): Cell => {
        const kind = kinds[i]!;
        if (["to_do", "todo", "task", "title", "text"].includes(kind)) return { text: task.due ? withoutDay(task.text) : task.text, value: task.text };
        if (kind === "page") return { text: isDay(task.title) ? shortDay(task.title) : task.title, value: task.title };
        if (["day", "due", "date"].includes(kind)) return { text: task.due ? nearDay(task.due, today) : "", value: task.due };
        if (kind === "done") return { text: task.done ? "Yes" : "No", value: task.done };
        return field(at.get(task.path), name, today, projects);
      }),
    ),
  };
}

/** The table with its worked-out columns, each made from the ones before it in its row and from the rest of the widget (`outer`). */
export function complete(part: Part, plain: Plain, today: string, figureOf: (value: Value) => string, outer?: Omit<Env, "today">): Rows {
  const names = plain.columns.map((c) => c.trim());
  const { titles, written, rows: worked } = withCalcs(names, plain.rows.map((row) => row.map((c) => c.value)), all(part, "calc"), today, outer);
  const rows = plain.rows.map((row, at): Row => {
    const made = worked[at]!.slice(written).map((found): Cell => ("problem" in found ? { text: "–", value: null, problem: found.problem } : { text: figureOf(found.value), value: found.value }));
    return { at, cells: [...row, ...made], ...(plain.paths ? { path: plain.paths[at] } : {}) };
  });
  return {
    opens: plain.opens ?? -1,
    rows,
    columns: titles.map((name, i) => {
      const values = rows.map((r) => r.cells[i]!.value).filter((v) => v !== null);
      return { name, slug: slug(name) || `column_${i + 1}`, calc: i >= written, numbers: values.length > 0 && values.every((v) => typeof v === "number") };
    }),
  };
}

/** The columns by name, for the sums of the widget; the first of two equal names wins. */
export const told = ({ columns, rows }: Rows): Record<string, Value> => Object.fromEntries(columns.map((c, i) => [c.slug, rows.map((r) => r.cells[i]!.value)] as const).reverse());

/** Rows in the order of one column, empty cells last either way. */
export function inOrder(rows: readonly Row[], column: number, down: boolean): Row[] {
  const of = (row: Row) => row.cells[column]?.value ?? null;
  return [...rows].sort((a, b) => {
    const [x, y] = [of(a), of(b)];
    if (x === null || y === null) return x === y ? a.at - b.at : x === null ? 1 : -1;
    const by = typeof x === "number" && typeof y === "number" ? x - y : typeof x === "number" ? -1 : typeof y === "number" ? 1 : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: "base" });
    return (down ? -by : by) || a.at - b.at;
  });
}

/** What stands under a column: `sum` and `average` of its numbers, any other word as it is. */
export function totalOf(asked: string, rows: readonly Row[], column: number): number | string | null {
  const what = asked.trim().toLowerCase();
  if (what !== "sum" && what !== "average") return asked.trim() || null;
  const numbers = rows.map((r) => r.cells[column]?.value).filter((v): v is number => typeof v === "number");
  return taken(what, numbers.length, numbers);
}
