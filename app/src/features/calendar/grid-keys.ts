// The Calendar's keys, as the ARIA grid pattern has them, and what a day is
// called for who does not see it. Pure; use-grid-keys.ts listens.

import { addDays, dateOf, daysInMonth, isoDay } from "../../lib/dates";
import { weekOf } from "./dates";
import { fullDay, type Mode } from "./layout";

type Keys = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey">;

/** The same day of the month `by` months on, or the last one where that month is shorter. */
export function monthsOn(day: string, by: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const first = new Date(y, m - 1 + by, 1);
  return isoDay(new Date(first.getFullYear(), first.getMonth(), Math.min(d, daysInMonth(first.getFullYear(), first.getMonth() + 1))));
}

/** The day a key goes to from `day`: ← → a day, ↑ ↓ a week (a day in the agenda, whose days stand under each other), Page Up
 * and Page Down a month (a week in the week), Home and End the ends of its week. Null for any other key. */
export function dayAt(event: Keys, day: string, mode: Mode, weekStart = 1): string | null {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  const down = mode === "agenda" ? 1 : 7;
  switch (event.key) {
    case "ArrowLeft":
      return addDays(day, -1);
    case "ArrowRight":
      return addDays(day, 1);
    case "ArrowUp":
      return addDays(day, -down);
    case "ArrowDown":
      return addDays(day, down);
    case "PageUp":
      return mode === "week" ? addDays(day, -7) : monthsOn(day, -1);
    case "PageDown":
      return mode === "week" ? addDays(day, 7) : monthsOn(day, 1);
    case "Home":
      return weekOf(day, weekStart)[0]!;
    case "End":
      return weekOf(day, weekStart)[6]!;
    default:
      return null;
  }
}

export type CalendarKey = "today" | "add" | "hours" | "plan" | Mode;

const LETTERS: Record<string, CalendarKey> = { t: "today", c: "add", m: "month", w: "week", a: "agenda", h: "hours", p: "plan" };

/** The calendar's letters: T today, C adds, M month, W week, A agenda, H the week's hours, P the to-dos without a day. */
export function calendarKey(event: Keys): CalendarKey | null {
  if (event.altKey || event.ctrlKey || event.metaKey) return null;
  return LETTERS[event.key.toLowerCase()] ?? null;
}

/** What is on a day, by kind. */
export interface DayCounts {
  todos: number;
  notes: number;
  events: number;
  /** Repeating to-dos that come back that day. */
  repeats: number;
  journal: boolean;
}

const some = (n: number, one: string) => (n > 0 ? [`${n} ${one}${n === 1 ? "" : "s"}`] : []);

/** "Friday, 25 December 2026, today, 2 to-dos, 1 event": the day, and in few words what is on it. */
export function dayWords(day: string, today: boolean, { todos, notes, events, repeats, journal }: DayCounts): string {
  return [fullDay(day), ...(today ? ["today"] : []), ...some(todos, "to-do"), ...some(notes, "note"), ...some(events, "event"), ...some(repeats, "repeat"), ...(journal ? ["journal"] : [])].join(", ");
}

export const isWeekend = (day: string): boolean => dateOf(day).getDay() % 6 === 0;
