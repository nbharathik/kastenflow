// The words for days that move with today: "today", "this week", "overdue".
// One list with one meaning for filters, collections, searches and agents;
// the core reads the same words (`kasten_core::days`) and `fixtures/days/`
// holds the cases both are held to.

import { addDays, dateOf, daysInMonth, isoDay, startOfWeek } from "./dates";

export const DAY_WORDS = ["today", "yesterday", "tomorrow", "this-week", "last-week", "last-7-days", "last-30-days", "next-7-days", "this-month", "last-month", "this-year", "overdue"] as const;

export type DayWord = (typeof DAY_WORDS)[number];

export const DAY_WORD_LABELS: Readonly<Record<DayWord, string>> = {
  today: "Today",
  yesterday: "Yesterday",
  tomorrow: "Tomorrow",
  "this-week": "This week",
  "last-week": "Last week",
  "last-7-days": "Last 7 days",
  "last-30-days": "Last 30 days",
  "next-7-days": "Next 7 days",
  "this-month": "This month",
  "last-month": "Last month",
  "this-year": "This year",
  overdue: "Overdue",
};

/** Days in a row, both ends included; null leaves an end open. */
export interface DaySpan {
  from: string | null;
  to: string | null;
}

/** The word `text` is, however it is written: `This week`, `this_week`. */
export function dayWordOf(text: unknown): DayWord | null {
  if (typeof text !== "string") return null;
  const wanted = text.trim().toLowerCase().replace(/[ _]/g, "-");
  return DAY_WORDS.find((word) => word === wanted) ?? null;
}

const pad = (n: number, size = 2) => String(n).padStart(size, "0");

function month(year: number, at: number): DaySpan {
  const start = `${pad(year, 4)}-${pad(at)}`;
  return { from: `${start}-01`, to: `${start}-${pad(daysInMonth(year, at))}` };
}

/** The days a word covers as of `today`, weeks starting on `weekStart` (1
 * Monday, 0 Sunday, 6 Saturday). The last 7 days are seven days, today
 * the last of them; the next 7 are today and the seven that follow, so that
 * what is due in a week is among them. `overdue` is every day before today: what is done is
 * never overdue, which whoever asks has to see to. */
export function daySpan(word: DayWord, today: string, weekStart = 1): DaySpan {
  const days = (from: number, to: number): DaySpan => ({ from: addDays(today, from), to: addDays(today, to) });
  const week = (shift: number): DaySpan => {
    const from = addDays(isoDay(startOfWeek(dateOf(today), weekStart)), shift);
    return { from, to: addDays(from, 6) };
  };
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  switch (word) {
    case "today":
      return days(0, 0);
    case "yesterday":
      return days(-1, -1);
    case "tomorrow":
      return days(1, 1);
    case "this-week":
      return week(0);
    case "last-week":
      return week(-7);
    case "last-7-days":
      return days(-6, 0);
    case "last-30-days":
      return days(-29, 0);
    case "next-7-days":
      return days(0, 7);
    case "this-month":
      return month(y, m);
    case "last-month":
      return m === 1 ? month(y - 1, 12) : month(y, m - 1);
    case "this-year":
      return { from: `${pad(y, 4)}-01-01`, to: `${pad(y, 4)}-12-31` };
    case "overdue":
      return { from: null, to: addDays(today, -1) };
  }
}

/** Whether `day` is in the span. */
export const inSpan = (day: string, span: DaySpan): boolean => (span.from === null || day >= span.from) && (span.to === null || day <= span.to);

/** A search with its day-words written out as days, so that "this week" starts
 * on the day the person's weeks do: `updated:this-week` becomes
 * `updated:2026-12-21..2026-12-27`. Quoted text stays. */
export function withDays(query: string, today: string, weekStart = 1): string {
  return query.replace(/"[^"]*"?|(?<!\S)(on|created|updated):(\S+)/gi, (all, field: string | undefined, value: string) => {
    const word = field === undefined ? null : dayWordOf(value);
    if (!word) return all;
    const { from, to } = daySpan(word, today, weekStart);
    return `${field}:${from ?? ""}..${to ?? ""}`;
  });
}
