// The Tasks view's tabs, filters and groups: which tasks show (by tab, by
// day, by where they live, by words) and how they gather. Pure.

import { isDay, longDay } from "../../lib/dates";
import { daySpan, dayWordOf, inSpan, type DayWord } from "../../lib/day-words";
import { lineIcon } from "../../ui/glyph";
import { STATUS_NAMES, type Status } from "../../ui/StatusMark";
import { listedDone, type ListedTask } from "../dashboard/task-rows";
import { isOver, type TaskEntry } from "./entries";

export { whereOf } from "./entries";

/** Open ones, or those that are done with them. */
export type StatusFilter = "open" | "all";
/** Any day, none, or one of the days' words. */
export type DueFilter = "any" | "none" | DayWord;

/** The words a to-do list offers, in the order of its menu. */
export const DUE_WORDS: readonly DayWord[] = ["overdue", "today", "tomorrow", "this-week", "next-7-days", "this-month"];

/** A saved filter's day; one this version does not know shows every day. */
export const readDue = (saved: unknown): DueFilter => (saved === "week" ? "next-7-days" : saved === "none" ? "none" : (dayWordOf(saved) ?? "any"));

export type TaskTab = "today" | "upcoming" | "all" | "projects" | "done";
export const TASK_TABS: readonly { value: TaskTab; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "upcoming", label: "Upcoming" },
  { value: "all", label: "All" },
  { value: "projects", label: "By project" },
  { value: "done", label: "Done" },
];

export type Grouping = "status" | "day" | "project" | "page" | "none";
export const GROUPINGS: readonly { value: Grouping; label: string }[] = [
  { value: "status", label: "Status" },
  { value: "day", label: "Day" },
  { value: "project", label: "Project" },
  { value: "page", label: "Page" },
  { value: "none", label: "Nothing" },
];

export interface TaskFilter {
  status: StatusFilter;
  due: DueFilter;
  /** "all", "journal", "other" (pages in no project) or "project:<folder>". */
  where: string;
  text: string;
}

export const ALL_TASKS: TaskFilter = { status: "open", due: "any", where: "all", text: "" };

/** Whether the entry is one of the tab's. */
function inTab(entry: TaskEntry, tab: TaskTab, status: StatusFilter, today: string): boolean {
  if (tab === "done") return entry.done;
  if (entry.done && !(status === "all" && tab === "all")) return false;
  if (tab === "today") return entry.due !== null && entry.due <= today;
  if (tab === "upcoming") return entry.due !== null && entry.due > today;
  return true;
}

export function filterTasks(entries: readonly TaskEntry[], tab: TaskTab, filter: TaskFilter, today: string, weekStart = 1): TaskEntry[] {
  const words = filter.text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const span = filter.due === "any" || filter.due === "none" ? null : daySpan(filter.due, today, weekStart);
  return entries.filter((entry) => {
    if (!inTab(entry, tab, filter.status, today)) return false;
    if (filter.where !== "all" && entry.where !== filter.where) return false;
    if (filter.due === "none" && entry.due) return false;
    if (span && (!entry.due || !inSpan(entry.due, span))) return false;
    // What is done is not overdue.
    if (filter.due === "overdue" && entry.done) return false;
    if (words.length === 0) return true;
    const hay = `${entry.name} ${entry.due ?? ""} ${entry.page}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** To-dos of pages alone, for a list that asks for them by state and day: those done a moment ago keep their place, as in the view. */
export function filterRows(rows: readonly ListedTask[], status: StatusFilter | "done", due: DueFilter, today: string, weekStart = 1): ListedTask[] {
  const span = due === "any" || due === "none" ? null : daySpan(due, today, weekStart);
  return rows.filter((row) => {
    const done = listedDone(row);
    if (status !== "all" && done !== (status === "done")) return false;
    if (due === "none") return !row.due;
    // What is done is not overdue.
    return !span || (row.due !== null && inSpan(row.due, span) && !(due === "overdue" && done));
  });
}

export interface TaskGroup {
  key: string;
  label: string;
  /** An icon string (ui/glyph.ts) before the label: the page's, or the place's. */
  icon?: string;
  status?: Status;
  /** The page the group is, when grouped by page. */
  path?: string;
  /** The day of the group, for what is added to it. */
  day?: string;
  /** The project's folder, for what is added to it. */
  project?: string;
  tone?: "late" | "today";
  items: TaskEntry[];
}

export const LATE = "!late";
const STATUS_ORDER: readonly Status[] = ["doing", "todo", "someday", "done", "dropped"];

type Head = Omit<TaskGroup, "items">;

/** The group an entry stands in. Groups are put in the order of their keys, by code point. */
function headOf(entry: TaskEntry, by: Grouping, today: string, projectTitle: (folder: string) => string): Head {
  if (by === "status") {
    // One ticked a moment ago stays where it was.
    const status = entry.row ? (entry.done ? "done" : "todo") : entry.status;
    return { key: `${STATUS_ORDER.indexOf(status)}${status}`, label: STATUS_NAMES[status], status };
  }
  if (by === "project") {
    const { where } = entry;
    if (where === "journal") return { key: "1", label: "Journal", icon: lineIcon("journal") };
    if (where === "other") return { key: "2", label: "Other pages", icon: lineIcon("page") };
    const project = where.slice("project:".length);
    const label = projectTitle(project);
    return { key: `0${label.toLowerCase()}/${project}`, label, icon: lineIcon("folder"), project };
  }
  if (by === "page") {
    // Tasks that are pages themselves stand together; a journal day is named as the journal names it.
    if (entry.note) return { key: "~pages", label: "Task pages", icon: lineIcon("tasks") };
    const day = isDay(entry.page);
    return { key: entry.path, label: day ? longDay(entry.page) : entry.page, icon: day ? lineIcon("journal") : entry.icon || lineIcon("page"), path: entry.path };
  }
  if (!entry.due) return { key: "~none", label: "No day" };
  if (entry.due < today && !entry.done) return { key: LATE, label: "Overdue", tone: "late" };
  if (entry.due === today) return { key: today, label: "Today", tone: "today", day: today };
  return { key: entry.due, label: longDay(entry.due), day: entry.due };
}

/** By day and time, those without a day last, else as listed. */
function byWhen(a: TaskEntry, b: TaskEntry): number {
  if (a.due !== b.due) return a.due === null ? 1 : b.due === null ? -1 : a.due < b.due ? -1 : 1;
  return a.at === b.at ? 0 : a.at === null ? 1 : b.at === null ? -1 : a.at < b.at ? -1 : 1;
}

/** Entries in their groups; one group without a name when they are not grouped. */
export function groupTasks(entries: readonly TaskEntry[], by: Grouping, today: string, projectTitle: (folder: string) => string, newestFirst = false): TaskGroup[] {
  const order = (items: TaskEntry[]) => (by === "page" ? items : items.sort(newestFirst ? (a, b) => byWhen(b, a) : byWhen));
  if (by === "none") return entries.length === 0 ? [] : [{ key: "", label: "", items: order([...entries]) }];
  const groups = new Map<string, TaskGroup>();
  const heads = new Map<string, Head>();
  for (const entry of entries) {
    // Making a header is slow for a day or a project's name: once for all that share it.
    const about = by === "page" ? (entry.note ? "~pages" : entry.path) : by === "project" ? entry.where : by === "day" ? `${entry.due}${entry.done}` : `${entry.row ? entry.done : entry.status}`;
    let head = heads.get(about);
    if (!head) heads.set(about, (head = headOf(entry, by, today, projectTitle)));
    const found = groups.get(head.key);
    if (found) found.items.push(entry);
    else groups.set(head.key, { ...head, items: [entry] });
  }
  const list = [...groups.values()];
  for (const group of list) order(group.items);
  // Pages as listed; for the rest "!late" comes first and "~none" last.
  if (by === "page") return list.sort((a, b) => Number(a.key === "~pages") - Number(b.key === "~pages"));
  const sorted = list.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return by === "day" && newestFirst ? sorted.reverse() : sorted;
}

/** The places to-dos and tasks live in, for the "Where" filter: everywhere,
 * each project by name, then the journal and pages in no project. */
export function placesOf(projects: readonly { folder: string; title: string }[]): { value: string; label: string }[] {
  const named = projects.map((p) => ({ value: `project:${p.folder}`, label: p.title })).sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: "base" }));
  return [{ value: "all", label: "Everywhere" }, ...named, { value: "journal", label: "Journal" }, { value: "other", label: "Other pages" }];
}

/** How the view was left, in this window. */
export interface SavedView {
  tab: TaskTab;
  /** The groups of the tab "All". */
  by: Grouping;
  /** The board of task pages instead of the list. */
  board: boolean;
  filter: TaskFilter;
}

/** Reads what was saved, by this version or one before it: those had a list or a board, and "open, done or all" as a filter. */
export function readSaved(raw: unknown): SavedView {
  const saved = (raw && typeof raw === "object" ? raw : {}) as { tab?: unknown; by?: unknown; mode?: unknown; filter?: Partial<Record<keyof TaskFilter, unknown>> };
  const status = saved.filter?.status;
  const tab = TASK_TABS.find((t) => t.value === saved.tab)?.value ?? (status === "done" ? "done" : "all");
  return {
    tab,
    by: GROUPINGS.find((g) => g.value === saved.by)?.value ?? "day",
    board: saved.mode === "board",
    filter: { status: status === "all" ? "all" : "open", due: readDue(saved.filter?.due), where: typeof saved.filter?.where === "string" ? saved.filter.where : "all", text: "" },
  };
}

/** What is saved, in words the versions before read as well. */
export const toSave = ({ tab, by, board, filter }: SavedView) => ({ tab, by, mode: board ? "board" : "list", filter: { ...filter, status: tab === "done" ? "done" : filter.status, text: "" } });

export { isOver };
