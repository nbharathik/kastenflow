// The Library's date filters: "Created" and "Updated" each take a preset
// (today, this or last week, this or last month), a chosen month or a
// custom range, and the search box takes `on:`, `created:` and `updated:`
// with a day, a month, a year, `a..b` or a word such as `last-week`. Spans are
// days, both ends included, as the core's: a note counts on the day it was
// where it was written.

import { dateOf, dayFrom, daysInMonth, isDay, isoDay, stampDay } from "../../lib/dates";
import { daySpan, dayWordOf, type DaySpan, type DayWord } from "../../lib/day-words";

/** A preset's id, `month:2026-09`, or `range:2026-09-01..2026-09-15` (either
 * end may be empty). Stored as text in the Library's preferences. */
export type DateFilter = "any" | "today" | "week" | "last-week" | "month" | "last-month" | `month:${string}` | `range:${string}`;

export const DATE_PRESETS: readonly { id: DateFilter; label: string }[] = [
  { id: "any", label: "Any time" },
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "last-week", label: "Last week" },
  { id: "month", label: "This month" },
  { id: "last-month", label: "Last month" },
];

const PRESET_IDS: readonly string[] = DATE_PRESETS.map((p) => p.id);
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** One end of a typed range or one value, a year, a month or a day: its first day, or its last. */
function unitDay(text: string, last: boolean): string | null {
  if (/^\d{4}$/.test(text)) return `${text}-${last ? "12-31" : "01-01"}`;
  const month = MONTH.exec(text);
  if (month) return `${text}-${last ? daysInMonth(Number(month[1]), Number(month[2])) : "01"}`;
  return isDay(text) ? text : null;
}

/** What `on:`, `created:` and `updated:` take: `2026-10-07`, `2026-10`,
 * `2026`, `a..b`, `a..`, `..b` or a day-word as of `today`; null for anything
 * else (it is a word then, as the core reads it). */
export function spanOfValue(value: string, today = dayFrom(0), weekStart = 1): DaySpan | null {
  const text = value.trim();
  const word = dayWordOf(text);
  if (word) return daySpan(word, today, weekStart);
  const dots = text.indexOf("..");
  const [a, b] = dots < 0 ? [text, text] : [text.slice(0, dots), text.slice(dots + 2)];
  if (!a && !b) return null;
  const from = a ? unitDay(a, false) : null;
  const to = b ? unitDay(b, true) : null;
  if ((a && from === null) || (b && to === null) || (from !== null && to !== null && from > to)) return null;
  return { from, to };
}

/** A stored value as a filter: a preset, a month or a range that reads; else "any". */
export function readDateFilter(value: unknown): DateFilter {
  if (typeof value !== "string") return "any";
  if (PRESET_IDS.includes(value)) return value as DateFilter;
  if (value.startsWith("month:") && MONTH.test(value.slice(6))) return value as DateFilter;
  if (value.startsWith("range:") && spanOfValue(value.slice(6)) !== null && value.includes("..")) return value as DateFilter;
  return "any";
}

/** The word of the day-words each preset is. */
const PRESET_WORDS: Partial<Record<DateFilter, DayWord>> = { today: "today", week: "this-week", "last-week": "last-week", month: "this-month", "last-month": "last-month" };

/** The span a filter means at `now`, weeks starting on `weekStart`; null for "any". */
export function dateFilterSpan(filter: DateFilter, now: number, weekStart = 1): DaySpan | null {
  if (filter === "any") return null;
  const word = PRESET_WORDS[filter];
  return word ? daySpan(word, isoDay(new Date(now)), weekStart) : spanOfValue(filter.slice(filter.indexOf(":") + 1));
}

/** The first day a filter for "Updated" lets through; null for "any". */
export const updatedSince = (filter: DateFilter, now: number, weekStart = 1): string | null => dateFilterSpan(filter, now, weekStart)?.from ?? null;

const MONTH_NAME = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });

/** "October 2026" for `2026-10`. */
export const monthName = (month: string): string => {
  const match = MONTH.exec(month);
  return match ? MONTH_NAME.format(dateOf(`${month}-01`)) : month;
};

/** What a filter says on its button and in the list: "This week", "October 2026",
 * "1 Oct 2026 to 15 Oct 2026". */
export function dateFilterLabel(filter: DateFilter): string {
  const preset = DATE_PRESETS.find((p) => p.id === filter);
  if (preset) return preset.label;
  if (filter.startsWith("month:")) return monthName(filter.slice(6));
  const [from = "", to = ""] = filter.slice(6).split("..");
  const [a, b] = [from && isDay(from) ? stampDay(from) : from, to && isDay(to) ? stampDay(to) : to];
  if (a && b) return `${a} to ${b}`;
  return a ? `From ${a}` : `Until ${b}`;
}

/** The month filter for `2026-10`, or "any" for nothing. */
export const monthFilter = (month: string): DateFilter => (MONTH.test(month) ? `month:${month}` : "any");

/** The range filter for two days (`""` leaves an end open); "any" for neither,
 * or for an end before the start. */
export function rangeFilter(from: string, to: string): DateFilter {
  const [a, b] = [isDay(from) ? from : "", isDay(to) ? to : ""];
  if (!a && !b) return "any";
  return readDateFilter(`range:${a}..${b}`) === "any" ? "any" : `range:${a}..${b}`;
}

/** The two days of a range filter, `""` for an open end. */
export function rangeEnds(filter: DateFilter): [string, string] {
  if (!filter.startsWith("range:")) return ["", ""];
  const [from = "", to = ""] = filter.slice(6).split("..");
  return [from, to];
}
