// The Tasks view's filters and groups: which to-dos show (open or done, by
// day, by where they live, by words) and how they gather. Pure.

import { isDay, longDay } from "../../lib/dates";
import { daySpan, dayWordOf, inSpan, type DayWord } from "../../lib/day-words";
import type { TaskRow } from "../../lib/vault/types";
import { lineIcon } from "../../ui/glyph";
import { listedDone, type ListedTask } from "../dashboard/task-rows";

export type StatusFilter = "open" | "done" | "all";
/** Any day, none, or one of the days' words. */
export type DueFilter = "any" | "none" | DayWord;

/** The words a to-do list offers, in the order of its menu. */
export const DUE_WORDS: readonly DayWord[] = ["overdue", "today", "tomorrow", "this-week", "next-7-days", "this-month"];

/** A saved filter's day; one this version does not know shows every day. */
export const readDue = (saved: unknown): DueFilter => (saved === "week" ? "next-7-days" : saved === "none" ? "none" : (dayWordOf(saved) ?? "any"));
export type Grouping = "page" | "day" | "project";

export interface TaskFilter {
  status: StatusFilter;
  due: DueFilter;
  /** "all", "journal", "other" (pages in no project) or "project:<folder>". */
  where: string;
  text: string;
}

export const ALL_TASKS: TaskFilter = { status: "open", due: "any", where: "all", text: "" };

/** Where a to-do lives, as `TaskFilter.where` names places. */
export function whereOf(path: string): string {
  const project = /^projects\/([^/]+)\//.exec(path)?.[1];
  if (project) return `project:${project}`;
  return path.startsWith("journal/") ? "journal" : "other";
}

export function filterTasks(rows: readonly ListedTask[], filter: TaskFilter, today: string, weekStart = 1): TaskRow[] {
  const words = filter.text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const span = filter.due === "any" || filter.due === "none" ? null : daySpan(filter.due, today, weekStart);
  return rows.filter((row) => {
    const done = listedDone(row);
    if (filter.status === "open" && done) return false;
    if (filter.status === "done" && !done) return false;
    if (filter.where !== "all" && whereOf(row.path) !== filter.where) return false;
    if (filter.due === "none" && row.due) return false;
    if (span && (!row.due || !inSpan(row.due, span))) return false;
    // What is done is not overdue.
    if (filter.due === "overdue" && done) return false;
    const hay = `${row.text} ${row.title}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export interface TaskGroup {
  key: string;
  label: string;
  /** An icon string (ui/glyph.ts) before the label: the page's, or the place's. */
  icon?: string;
  /** The page the group is, when grouped by page. */
  path?: string;
  tone?: "late" | "today";
  rows: TaskRow[];
}

/** Groups by page (as listed), by day (overdue, today, each day, then no
 * day) or by project (projects by name, then the journal and other pages). */
export function groupTasks(rows: readonly ListedTask[], by: Grouping, today: string, projectTitle: (folder: string) => string): TaskGroup[] {
  const groups = new Map<string, TaskGroup>();
  const add = (key: string, make: () => Omit<TaskGroup, "rows">, row: TaskRow) => {
    const found = groups.get(key) ?? { ...make(), rows: [] };
    found.rows.push(row);
    groups.set(key, found);
  };
  for (const row of rows) {
    if (by === "page") {
      // A journal day is named as the journal names it.
      const day = isDay(row.title);
      add(row.path, () => ({ key: row.path, label: day ? longDay(row.title) : row.title, icon: day ? lineIcon("journal") : row.icon || lineIcon("page"), path: row.path }), row);
    }
    else if (by === "project") {
      const where = whereOf(row.path);
      const label = where === "journal" ? "Journal" : where === "other" ? "Other pages" : projectTitle(where.slice("project:".length));
      const icon = lineIcon(where === "journal" ? "journal" : where === "other" ? "page" : "folder");
      const order = where.startsWith("project:") ? `0${label.toLowerCase()}` : where === "journal" ? "1" : "2";
      add(order, () => ({ key: order, label, icon }), row);
    } else if (!row.due) add("~none", () => ({ key: "~none", label: "No day" }), row);
    else if (row.due < today && !listedDone(row)) add("!late", () => ({ key: "!late", label: "Overdue", tone: "late" }), row);
    else if (row.due === today) add(row.due, () => ({ key: row.due!, label: "Today", tone: "today" }), row);
    else add(row.due, () => ({ key: row.due!, label: longDay(row.due!) }), row);
  }
  const list = [...groups.values()];
  // By code point, so "!late" comes first and "~none" last.
  return by === "page" ? list : list.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** The places to-dos and tasks live in, for the "Where" menu: everywhere,
 * each project by name, then the journal and pages in no project. */
export function placesOf(projects: readonly { folder: string; title: string }[]): { value: string; label: string }[] {
  const named = projects.map((p) => ({ value: `project:${p.folder}`, label: p.title })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" }));
  return [{ value: "all", label: "Everywhere" }, ...named, { value: "journal", label: "Journal" }, { value: "other", label: "Other pages" }];
}
