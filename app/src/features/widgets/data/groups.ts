// What a question found, gathered for a chart: by day, week or month with the
// empty ones between, or by status, project, tag or a property.

import { addDays, dateOf, dayOf, isoDay, nearDay, startOfWeek, stampDay } from "../../../lib/dates";
import type { DaySpan } from "../../../lib/day-words";
import type { NoteMeta } from "../../../lib/vault/types";
import { listedDone, type ListedTask } from "../../dashboard/task-rows";
import { valueOf } from "../../tags/model";
import { changedOn, keyIn } from "./query";
import { numberIn, taken, type Take } from "./numbers";

/** One to-do or page that fits. */
export interface Item {
  note: NoteMeta;
  day: string | null;
  task?: ListedTask;
}

export interface Group {
  key: string;
  label: string;
  /** The label in full, where the short one leaves something out. */
  title: string;
  value: number | null;
}

export interface Grouped {
  groups: Group[];
  /** Groups follow one another in time. */
  time: boolean;
  /** One quiet line about what the groups leave out. */
  note: string | null;
}

export interface GroupHow {
  by: string;
  take: Take;
  /** The number property that is added up. */
  property: string | null;
  /** The days the question spans; null when it is not about days. */
  span: DaySpan | null;
  today: string;
  weekStart: number;
  /** The tag that was asked for, which all of them have. */
  tag?: string | null;
}

export const itemsOfPages = (pages: readonly NoteMeta[]): Item[] => pages.map((note) => ({ note, day: changedOn(note) }));

export function itemsOfTasks(tasks: readonly ListedTask[], notes: readonly NoteMeta[]): Item[] {
  const at = new Map(notes.map((n) => [n.path, n]));
  return tasks.flatMap((task) => {
    const note = at.get(task.path);
    return note ? [{ note, day: task.due, task }] : [];
  });
}

/** What `take` gives for these: a page's number counts once, however many of its to-dos fit. */
export function measure(items: readonly Item[], take: Take, property: string | null): number | null {
  if (take === "count") return items.length;
  const pages = new Set(items.map((i) => i.note));
  const numbers = property === null ? [] : [...pages].map((n) => numberIn(valueOf(n, keyIn([n], property)))).filter((n): n is number => n !== null);
  return taken(take, items.length, numbers);
}

/** More than this many days, weeks or months are not drawn; the latest are. */
const MOST = 370;
/** More groups than this are gathered in "Other". */
export const MOST_GROUPS = 12;

const MONTH = new Intl.DateTimeFormat(undefined, { month: "short" });
const MONTH_YEAR = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const DAY = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });

type Unit = "day" | "week" | "month";
const isUnit = (by: string): by is Unit => by === "day" || by === "week" || by === "month";

const startOf = (unit: Unit, day: string, weekStart: number) => (unit === "day" ? day : unit === "week" ? isoDay(startOfWeek(dateOf(day), weekStart)) : `${day.slice(0, 7)}-01`);
const after = (unit: Unit, day: string) => (unit === "month" ? `${addDays(day, 31).slice(0, 7)}-01` : addDays(day, unit === "week" ? 7 : 1));

function byTime(items: readonly Item[], unit: Unit, how: GroupHow): Grouped {
  const dated = items.filter((i) => i.day !== null);
  const left = items.length - dated.length;
  const days = dated.map((i) => i.day!).sort();
  const note = left > 0 ? `${left} without a day` : null;
  const from = how.span?.from ?? days[0];
  // "Overdue" has no first day, and "any" neither end: they go as far as there is something.
  const to = how.span?.to ?? days.at(-1);
  if (from === undefined || to === undefined || (how.span === null && days.length === 0)) return { groups: [], time: true, note };
  const held = new Map<string, Item[]>();
  for (const item of dated) {
    const key = startOf(unit, item.day!, how.weekStart);
    held.set(key, [...(held.get(key) ?? []), item]);
  }
  const groups: Group[] = [];
  const last = startOf(unit, to, how.weekStart);
  let day = startOf(unit, from, how.weekStart);
  // One day written a thousand years off must not make a thousand years of days.
  const reach = addDays(last, -(unit === "day" ? 1 : unit === "week" ? 7 : 31) * MOST);
  const cut = day < reach;
  if (cut) day = startOf(unit, reach, how.weekStart);
  for (; day <= last; day = after(unit, day)) {
    const date = dateOf(day);
    const mine = held.get(day) ?? [];
    const value = measure(mine, how.take, how.property);
    const label = unit === "month" ? MONTH.format(date) : DAY.format(date);
    const title = unit === "month" ? MONTH_YEAR.format(date) : unit === "week" ? `Week of ${stampDay(day)}` : Math.abs(dateOf(how.today).getTime() - date.getTime()) < 172_800_000 ? nearDay(day, how.today) : stampDay(day);
    groups.push({ key: day, label, title, value });
  }
  return { groups, time: true, note: note ?? (cut ? "Only the latest are shown" : null) };
}

const text = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(text);
  if (value === null || value === undefined || value === "") return [];
  return typeof value === "boolean" ? [value ? "Yes" : "No"] : [String(value).trim()].filter(Boolean);
};

export function groupsOf(items: readonly Item[], how: GroupHow, notes: readonly NoteMeta[]): Grouped {
  const by = how.by.trim().toLowerCase();
  if (isUnit(by)) return byTime(items, by, how);
  const projects = by === "project" ? new Map(notes.filter((n) => n.kind === "project").map((n) => [n.project, n.title])) : null;
  const asked = how.tag?.toLowerCase();
  const namesOf = (item: Item): string[] => {
    if (by === "status" && item.task) return [listedDone(item.task) ? "Done" : "Open"];
    if (projects) return item.note.project === null ? [] : [projects.get(item.note.project) ?? item.note.project];
    if (by === "tag" || by === "tags") return item.note.tags.filter((t) => t.toLowerCase() !== asked).map((t) => `#${t}`);
    return text(valueOf(item.note, keyIn([item.note], how.by.trim())));
  };
  const held = new Map<string, { label: string; items: Item[] }>();
  const none: Item[] = [];
  for (const item of items) {
    const names = new Map(namesOf(item).map((name) => [name.toLowerCase(), name]));
    if (names.size === 0) none.push(item);
    for (const [id, label] of names) {
      const group = held.get(id) ?? { label, items: [] };
      group.items.push(item);
      held.set(id, group);
    }
  }
  const made = [...held].map(([id, g]) => ({ key: id, label: g.label, items: g.items, value: measure(g.items, how.take, how.property) }));
  // Days and numbers stand in their own order, names with the largest first.
  const ordered = made.length > 0 && made.every((g) => dayOf(g.label) !== null || numberIn(g.label) !== null);
  made.sort((a, b) => (ordered ? a.label.localeCompare(b.label, undefined, { numeric: true }) : (b.value ?? -Infinity) - (a.value ?? -Infinity) || a.label.localeCompare(b.label)));
  const shown = made.length > MOST_GROUPS ? made.slice(0, MOST_GROUPS - 1) : made;
  const rest = made.slice(shown.length);
  const groups: Group[] = shown.map(({ key: id, label, value }) => ({ key: id, label, title: label, value }));
  if (rest.length > 0) {
    // An item with two of these names counts once.
    const others = [...new Set(rest.flatMap((g) => g.items))];
    groups.push({ key: "\u0000other", label: "Other", title: `${rest.length} others`, value: measure(others, how.take, how.property) });
  }
  if (none.length > 0) groups.push({ key: "\u0000none", label: `No ${by === "tags" ? "tag" : by}`, title: `No ${by === "tags" ? "tag" : by}`, value: measure(none, how.take, how.property) });
  return { groups, time: false, note: null };
}
