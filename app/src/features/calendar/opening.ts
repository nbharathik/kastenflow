// Where a database's calendar opens, and where its pages are when the period
// shown has none. Pure, table-tested.

import { daysBetween } from "../../lib/dates";
import { monthTitle } from "../../lib/month";
import type { DateItem } from "./dates";
import type { DateRange } from "./ranges";

type Days = readonly { start: string; end: string }[];

/** The days pages stand on: one, or from the first to the last. */
export const daysOf = (items: readonly Pick<DateItem, "day">[], ranges: readonly Pick<DateRange, "start" | "end">[]): Days => [...items.map(({ day }) => ({ start: day, end: day })), ...ranges];

/** Today where its month has a page, else the day of the page nearest to it (of two as near, the one to come); today without any. */
export function openingDay(days: Days, today: string): string {
  const month = today.slice(0, 7);
  if (days.some(({ start, end }) => start.slice(0, 7) <= month && end.slice(0, 7) >= month)) return today;
  let best = today;
  let near = Infinity;
  for (const { start, end } of days) {
    const day = start > today ? start : end;
    const far = Math.abs(daysBetween(today, day));
    if (far < near || (far === near && day > best)) [best, near] = [day, far];
  }
  return best;
}

/** From `first` to `last` nothing stands: the day of the nearest page after them, else before them. Null when something does, or there is none at all. */
export function elsewhere(days: Days, first: string, last: string): { day: string; next: boolean } | null {
  let after: string | null = null;
  let before: string | null = null;
  for (const { start, end } of days) {
    if (start <= last && end >= first) return null;
    if (start > last && (after === null || start < after)) after = start;
    if (end < first && (before === null || end > before)) before = end;
  }
  if (after !== null) return { day: after, next: true };
  return before === null ? null : { day: before, next: false };
}

/** "Next: September 2026", or "Last: …" where the pages are all behind. */
export const elsewhereLabel = ({ day, next }: { day: string; next: boolean }): string => `${next ? "Next" : "Last"}: ${monthTitle(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1)}`;
