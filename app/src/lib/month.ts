// The grids a month and a week draw, and their names, in the reader's language
// and from the day their weeks start on.

import { dateOf, isoDay, startOfWeek } from "./dates";

/** Six weeks of days covering `month` (0-11) of `year`, as a month view draws them. */
export function monthGrid(year: number, month: number, weekStart = 1): string[][] {
  const first = startOfWeek(new Date(year, month, 1), weekStart);
  return Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => isoDay(new Date(first.getFullYear(), first.getMonth(), first.getDate() + w * 7 + d))));
}

/** The seven days of the week holding `day`. */
export function weekOf(day: string, weekStart = 1): string[] {
  const first = startOfWeek(dateOf(day), weekStart);
  return Array.from({ length: 7 }, (_, i) => isoDay(new Date(first.getFullYear(), first.getMonth(), first.getDate() + i)));
}

/** Short weekday names in the reader's language, from `weekStart`. */
export function weekdayNames(weekStart = 1, style: "long" | "short" | "narrow" = "short"): string[] {
  // 2026-06-01 is a Monday.
  return Array.from({ length: 7 }, (_, i) => new Date(2026, 5, 1 + ((i + weekStart - 1 + 7) % 7)).toLocaleDateString(undefined, { weekday: style }));
}

/** "September 2026". */
export const monthTitle = (year: number, month: number) => new Date(year, month, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
