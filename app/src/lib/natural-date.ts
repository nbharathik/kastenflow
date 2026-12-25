// Dates and times as people type them, for the `@` menu: "tomorrow", "fri",
// "next fri 3pm", "in 3 days", "oct 12", "12 oct 2027", "2026-10-07 14:00",
// "14:00", "2pm", "noon", "now". Nothing here reads the clock or the
// preferences: the caller passes `now` and the day weeks start on, so every
// rule can be tested.

import { addDays, dateOf, daysInMonth, isoDay, isRealDate, startOfWeek } from "./dates";

export interface WhenOptions {
  /** The moment "today" and "now" mean. */
  now?: Date;
  /** The day weeks start on: 1 Monday (the default), 0 Sunday, 6 Saturday. */
  weekStart?: number;
  /** A day without a year or week is the last one, not the next: for when something was made. */
  past?: boolean;
  /** With `past`: the first one on or after this day where the last one falls before it, as the end of a range does. */
  after?: string | null;
  /** Typed into a field that holds nothing but a day, so digits alone ("24/12", "1.10."), a year of two digits and
   * a bare "3 days" are one too: which of day and month comes first in digits with slashes or dashes. */
  digits?: "day-month" | "month-day";
}

/** The options with their defaults, and the day it is. */
interface Now extends Pick<WhenOptions, "after" | "digits"> {
  today: Date;
  weekStart: number;
  past: boolean;
}

/** A day and, if one was typed, a time of day. */
export interface When {
  /** `YYYY-MM-DD`, a day that exists. */
  day: string;
  /** `HH:MM` on 24 hours. */
  time: string | null;
  /** False when only a time was typed, so the day is today by default. */
  dated: boolean;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
/** Short forms that are not the start of the full name. */
const WEEKDAY_ALIASES: Record<string, number> = { weds: 3 };

/** The index of the word in `words` that `typed` starts (three letters or more). */
function wordIndex(words: readonly string[], typed: string): number {
  return typed.length >= 3 ? words.findIndex((word) => word.startsWith(typed)) : -1;
}

const weekdayOf = (typed: string) => WEEKDAY_ALIASES[typed] ?? wordIndex(WEEKDAYS, typed);

const pad = (n: number) => String(n).padStart(2, "0");

// A clock time at the end of the text or the start of it: `14:00`, `2pm`,
// `2:30 pm`, `noon`, `midnight`, `now`, each with an optional "at" or "@".
const CLOCK = "(?:\\d{1,2}:\\d{2}(?:\\s*[ap]m)?|\\d{1,2}\\s*[ap]m|noon|midnight|now)";
const TRAILING = new RegExp(`(?:^|\\s)(?:at\\s+|@\\s*)?(${CLOCK})$`);
const LEADING = new RegExp(`^(?:at\\s+|@\\s*)?(${CLOCK})(?:\\s+(?:on\\s+)?|$)`);

/** `HH:MM` for a clock word, or null when it is no time (`25:00`, `13pm`). */
function clockTime(word: string, now: Date): string | null {
  if (word === "noon") return "12:00";
  if (word === "midnight") return "00:00";
  if (word === "now") return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const match = /^(\d{1,2})(?::(\d{2}))?\s*([ap]m)?$/.exec(word);
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = match[2] === undefined ? 0 : Number(match[2]);
  if (minute > 59) return null;
  if (match[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (match[3] === "pm" ? 12 : 0);
  } else if (hour > 23) return null;
  return `${pad(hour)}:${pad(minute)}`;
}

const dayText = (year: number, month: number, day: number) => `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}`;

/** A month and day, in the year typed, or else the next one on or after
 * today, or the last one up to it for `past` (Feb 29 waits for a leap year);
 * null when no such day exists. */
function monthDay(month: number, day: number, year: number | null, { today, past, after }: Now): string | null {
  if (year !== null) return isRealDate(year, month, day) ? dayText(year, month, day) : null;
  const find = (from: string, back: boolean) => {
    for (let n = 0; n <= 8; n++) {
      const y = Number(from.slice(0, 4)) + (back ? -n : n);
      const found = dayText(y, month, day);
      if (isRealDate(y, month, day) && (back ? found <= from : found >= from)) return found;
    }
    return null;
  };
  const found = find(isoDay(today), past);
  return past && after && found && found < after ? find(after, false) : found;
}

/** The day `day` of a month, "the 5th": the next one on or after today, or the last one up to it for `past`. */
function dayOfMonth(day: number, { today, past }: Now): string | null {
  const now = isoDay(today);
  for (let n = 0; n <= 2; n++) {
    const month = new Date(today.getFullYear(), today.getMonth() + (past ? -n : n), 1);
    const found = dayText(month.getFullYear(), month.getMonth() + 1, day);
    if (isRealDate(month.getFullYear(), month.getMonth() + 1, day) && (past ? found <= now : found >= now)) return found;
  }
  return null;
}

/** The year two digits mean: the one nearest to now that ends in them. */
function wholeYear(typed: string, today: Date): number {
  if (typed.length > 2) return Number(typed);
  const now = today.getFullYear();
  const year = now - (now % 100) + Number(typed);
  return year > now + 50 ? year - 100 : year <= now - 50 ? year + 100 : year;
}

/** A day in digits alone: `24.12.2026` and `1.10.` are a day and a month, as dots are used; with slashes or dashes
 * the order is the reader's, unless only the other one is a date. A year of four digits may lead. */
function digitDay(phrase: string, at: Now): string | null {
  const yearFirst = /^(\d{4})([-/.]) ?(\d{1,2})\2 ?(\d{1,2})\.?$/.exec(phrase);
  if (yearFirst) return monthDay(Number(yearFirst[3]), Number(yearFirst[4]), Number(yearFirst[1]), at);
  const found = /^(\d{1,2})([-/.]) ?(\d{1,2})(?:\2 ?(\d{4}|\d{2})?\.?)?$/.exec(phrase);
  if (!found) return null;
  const [a, b] = [Number(found[1]), Number(found[3])];
  let [day, month] = found[2] === "." || at.digits === "day-month" ? [a, b] : [b, a];
  if (month > 12) [day, month] = [month, day];
  return monthDay(month, day, found[4] === undefined ? null : wholeYear(found[4], at.today), at);
}

type Reach = "upcoming" | "past" | "next" | "last";

/** A weekday (0 Sunday to 6): upcoming is the first on or after today, past the last up to it, `next`
 * and `last` the one in the week after or before this week, weeks starting on `weekStart`. */
function weekday(target: number, reach: Reach, { today, weekStart }: Now): string {
  if (reach === "upcoming") return addDays(isoDay(today), (target - today.getDay() + 7) % 7);
  if (reach === "past") return addDays(isoDay(today), -((today.getDay() - target + 7) % 7));
  const within = (target - weekStart + 7) % 7;
  return addDays(isoDay(startOfWeek(today, weekStart)), (reach === "next" ? 7 : -7) + within);
}

/** The day of the month of `today`, `months` on, or the last one when that month is shorter; null past the calendar's years. */
function monthsOn(months: number, today: Date): string | null {
  const count = today.getFullYear() * 12 + today.getMonth() + months;
  const [year, month] = [Math.floor(count / 12), (((count % 12) + 12) % 12) + 1];
  return year < 1 || year > 9999 ? null : dayText(year, month, Math.min(today.getDate(), daysInMonth(year, month)));
}

const UNITS: [RegExp, (n: number, today: Date) => string | null][] = [
  [/^d(?:ays?)?$/, (n, today) => addDays(isoDay(today), n)],
  [/^w(?:eeks?)?$/, (n, today) => addDays(isoDay(today), n * 7)],
  [/^months?$/, monthsOn],
  [/^years?$/, (n, today) => monthsOn(n * 12, today)],
];

const COUNTS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** "3 days", "a week", "two months". */
const COUNT = `(?:(\\d+)\\s*|(an?|${COUNTS.join("|")})\\s+)([a-z]+)`;
const AHEAD = new RegExp(`^in\\s+${COUNT}$`);
const AGO = new RegExp(`^${COUNT}\\s+ago$`);
const BARE = new RegExp(`^${COUNT}$`);

/** "in 3 weeks", "two days ago"; a bare "3 days" is ahead, or ago for `past`, where only a day is typed. */
function counted(phrase: string, { today, past, digits }: Now): string | null {
  const [ahead, ago] = [AHEAD.exec(phrase), AGO.exec(phrase)];
  const found = ahead ?? ago ?? (digits ? BARE.exec(phrase) : null);
  if (!found) return null;
  const n = found[1] === undefined ? Math.max(COUNTS.indexOf(found[2]!), 0) + 1 : Number(found[1]);
  const unit = UNITS.find(([pattern]) => pattern.test(found[3]!));
  return unit && n <= 3650 ? unit[1](ago || (!ahead && past) ? -n : n, today) : null;
}

/** The first day of the week, month or year `by` after this one. */
function startOf(unit: string, by: number, { today, weekStart }: Now): string | null {
  if (unit === "week") return addDays(isoDay(startOfWeek(today, weekStart)), by * 7);
  if (unit === "month") return isoDay(new Date(today.getFullYear(), today.getMonth() + by, 1));
  return unit === "year" ? dayText(today.getFullYear() + by, 1, 1) : null;
}

const ORDINAL = "(?:st|nd|rd|th)";

/** The day a phrase without a time names, or null. */
function dayOf(phrase: string, at: Now): string | null {
  const { today, past, after } = at;
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(phrase);
  if (iso) return monthDay(Number(iso[2]), Number(iso[3]), Number(iso[1]), at);
  const inDigits = at.digits ? digitDay(phrase, at) : null;
  if (inDigits) return inDigits;

  const word = /^(?:(next|this|last)\s+)?([a-z]+)\.?$/.exec(phrase);
  if (word) {
    const [, how, typed] = word as unknown as [string, "next" | "this" | "last" | undefined, string];
    const start = how && how !== "this" ? startOf(typed, how === "next" ? 1 : -1, at) : null;
    if (start) return start;
    const target = weekdayOf(typed);
    if (target >= 0) {
      const found = weekday(target, how === "next" ? "next" : how === "last" ? "last" : past && !how ? "past" : "upcoming", at);
      return past && !how && after && found < after ? weekday(target, "upcoming", { ...at, today: dateOf(after) }) : found;
    }
    // "today", "tomorrow" and "yesterday" stand alone.
    if (!how) {
      const offset = wordIndex(["yesterday", "today", "tomorrow"], typed);
      if (offset >= 0) return addDays(isoDay(today), offset - 1);
      if (typed === "tmrw" || typed === "tmr") return addDays(isoDay(today), 1);
    }
    return null;
  }
  const beyond = /^(?:the )?day (after tomorrow|before yesterday)$/.exec(phrase);
  if (beyond) return addDays(isoDay(today), beyond[1] === "after tomorrow" ? 2 : -2);

  const relative = counted(phrase, at);
  if (relative) return relative;
  const nth = new RegExp(`^${at.digits ? "(?:the )?" : "the "}(\\d{1,2})${ORDINAL}$`).exec(phrase);
  if (nth) return dayOfMonth(Number(nth[1]), at);

  const year = at.digits ? "(\\d{4}|\\d{2})" : "(\\d{4})";
  const monthFirst = new RegExp(`^([a-z]{3,9})\\.?\\s+(\\d{1,2})${ORDINAL}?(?:\\s+${year})?$`).exec(phrase);
  const dayFirst = monthFirst ? null : new RegExp(`^(\\d{1,2})${ORDINAL}?\\s+(?:of\\s+)?([a-z]{3,9})\\.?(?:\\s+${year})?$`).exec(phrase);
  const parts = monthFirst ? { name: monthFirst[1]!, day: monthFirst[2]!, year: monthFirst[3] } : dayFirst ? { name: dayFirst[2]!, day: dayFirst[1]!, year: dayFirst[3] } : null;
  if (parts) {
    const month = wordIndex(MONTHS, parts.name);
    return month < 0 ? null : monthDay(month + 1, Number(parts.day), parts.year === undefined ? null : wholeYear(parts.year, today), at);
  }
  return null;
}

/** The day and month without a year mean, as `parseWhen` reads them. */
export function yearlessDay(month: number, day: number, options: WhenOptions = {}): string | null {
  return monthDay(month, day, null, nowOf(options));
}

function nowOf({ now = new Date(), weekStart = 1, past = false, after, digits }: WhenOptions): Now {
  return { today: new Date(now.getFullYear(), now.getMonth(), now.getDate()), weekStart, past, after, digits };
}

/** What `input` means as a day and time, or null when it is neither or
 * names a day that does not exist (`feb 30`, `2026-13-45`, `25:00`).
 *
 * A weekday alone (`fri`, `this fri`) is the first one on or after today;
 * `next fri` and `last fri` are that weekday in the week after or before
 * this one, as `next week` and `next month` are their first day. A month and day
 * without a year is the next one on or after today. */
export function parseWhen(input: string, options: WhenOptions = {}): When | null {
  const now = options.now ?? new Date();
  const at = nowOf({ ...options, now });
  let text = input.toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ").trim().replace(/^on /, "");
  if (!text) return null;

  let time: string | null = null;
  const tail = TRAILING.exec(text);
  const head = tail ? null : LEADING.exec(text);
  const clock = tail?.[1] ?? head?.[1];
  if (clock !== undefined) {
    time = clockTime(clock, now);
    if (time === null) return null;
    text = tail ? text.slice(0, tail.index).trim() : text.slice(head![0].length).trim();
  }
  if (!text) return time === null ? null : { day: isoDay(at.today), time, dated: false };
  const day = dayOf(text, at);
  return day === null ? null : { day, time, dated: true };
}

/** The Markdown a page stores for `when`: the day as a link, then the time
 * as plain text (`[[2026-10-07]] 09:00`). */
export const whenMarkdown = (when: When) => `[[${when.day}]]${when.time ? ` ${when.time}` : ""}`;
