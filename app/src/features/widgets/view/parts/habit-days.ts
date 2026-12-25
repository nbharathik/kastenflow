// The days a habit shows, and what is said about them.

import { addDays, dateOf, daysBetween, isoDay, startOfWeek } from "../../../../lib/dates";

/** `weeks` weeks of seven days, the one with today last. */
export function weeksTo(today: string, weeks: number, weekStart: number): string[] {
  const first = addDays(isoDay(startOfWeek(dateOf(today), weekStart)), -7 * (weeks - 1));
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i));
}

/** The last `count` days, today last. */
export const lastDays = (today: string, count: number): string[] => Array.from({ length: count }, (_, i) => addDays(today, i - count + 1));

/** The days done one after the other up to now. Today counts once it is done; until then the row up to yesterday still stands. */
export function inARow(done: ReadonlySet<string>, today: string): number {
  let day = done.has(today) ? today : addDays(today, -1);
  let count = 0;
  for (; done.has(day); day = addDays(day, -1)) count++;
  return count;
}

export function doneThisWeek(done: ReadonlySet<string>, today: string, weekStart: number): number {
  return weeksTo(today, 1, weekStart).filter((day) => done.has(day) && daysBetween(day, today) >= 0).length;
}

/** "4 of 5 this week · 12 in a row". */
export function habitWords(done: ReadonlySet<string>, today: string, weekStart: number, goal: number | undefined): string {
  const [week, row] = [doneThisWeek(done, today, weekStart), inARow(done, today)];
  return [goal ? `${week} of ${goal} this week` : `${week} this week`, row > 1 && `${row} in a row`].filter(Boolean).join(" · ");
}
