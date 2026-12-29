// Days and times as the app itself writes them, read back in any language:
// "23 de dez. de 2026", "2026年12月23日", "23 ธ.ค. 2569", "下午2:30". A date
// field shows its value so, and somebody corrects one digit in it. Each
// language has its own words, signs and order, and some their own years, so
// nothing is taken apart: the days of the year that was typed are written the
// same way, and the one that reads the same is it.

import { CLOCK_STYLE, DATE_STYLE, dateOf, daysInMonth, isoDay } from "./dates";

export interface OwnDays {
  /** The day `text` is, written in full; null for anything else. */
  day(text: string): string | null;
  /** The month and day `text` is, written without its year. */
  monthDay(text: string): { month: number; day: number } | null;
  /** The time `text` ends in, `HH:MM`, and what stands before it. */
  time(text: string): { at: string; rest: string } | null;
  /** The reader's names of months (0 January) and weekdays (0 Monday), long and short. */
  names: { months: ReadonlyMap<string, number>; weekdays: ReadonlyMap<string, number> };
  /** The words that only join a date together: the "de" of "23 de dez. de 2026". */
  joins: ReadonlySet<string>;
  /** Which comes first in this language. */
  order: "day-month" | "month-day";
}

/** A digit of any script as 0 to 9. Each script's ten stand in a row, from its zero. */
function latin(digit: string): string {
  let value = 0;
  while (value < 9 && /^\p{Nd}$/u.test(String.fromCodePoint(digit.codePointAt(0)! - value - 1))) value++;
  return String(value);
}

/** Text in one spelling: small letters, digits 0 to 9, no invisible marks, plain spaces. */
const even = (text: string) =>
  text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\p{Cf}/gu, "")
    .replace(/[^\d\P{Nd}]/gu, latin)
    .replace(/\s+/g, " ")
    .trim();

/** Only the words and digits of it: a stop or a comma more or less is the same day. */
const plain = (text: string) =>
  even(text)
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim();

/** A word as the names are looked up: small letters, without stops. */
export const nameKey = (word: string) => even(word).replace(/[.\s]/g, "");

/** Reads days as `locale` writes them, the reader's own without one. */
export function ownDays(locale?: string): OwnDays {
  const date = new Intl.DateTimeFormat(locale, DATE_STYLE);
  const clock = new Intl.DateTimeFormat(locale, CLOCK_STYLE);
  const yearShown = (day: string) => Number(plain(date.formatToParts(dateOf(day)).find((p) => p.type === "year")?.value ?? ""));
  // Where the years are counted otherwise (2569 for 2026), their distance from ours, now.
  const now = new Date().getFullYear();
  const apart = (yearShown(`${now}-07-01`) || now) - now;

  const years = new Map<number, Map<string, string>>();
  /** Every day of a year of ours, by how it is written here. */
  function daysOf(year: number): Map<string, string> {
    let days = years.get(year);
    if (days) return days;
    days = new Map();
    // In digits alone too, where the reader's own order would name another year.
    const styles = apart === 0 ? [date] : [date, new Intl.DateTimeFormat(locale, { ...DATE_STYLE, month: "numeric" })];
    for (let month = 1; month <= 12; month++) {
      for (let d = 1; d <= daysInMonth(year, month); d++) {
        const at = new Date(year, month - 1, d);
        for (const style of styles) days.set(plain(style.format(at)), isoDay(at));
      }
    }
    years.set(year, days);
    return days;
  }

  let brief: Map<string, { month: number; day: number }> | null = null;
  function briefDays() {
    if (brief) return brief;
    brief = new Map();
    // Without a year only where the months are ours. 2028 has a 29 February.
    if (new Intl.DateTimeFormat(locale).resolvedOptions().calendar !== "gregory") return brief;
    const style = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
    for (let month = 1; month <= 12; month++) {
      for (let day = 1; day <= daysInMonth(2028, month); day++) {
        const shown = plain(style.format(new Date(2028, month - 1, day)));
        // Digits alone are read elsewhere: "9 10" may have been a time.
        if (/\p{L}/u.test(shown)) brief.set(shown, { month, day });
      }
    }
    return brief;
  }

  const months = new Map<string, number>();
  const weekdays = new Map<string, number>();
  const joins = new Set<string>();
  for (const month of ["long", "short"] as const) {
    // A month beside a day is another word than alone in some languages.
    const beside = new Intl.DateTimeFormat(locale, { day: "numeric", month, year: "numeric" });
    const alone = new Intl.DateTimeFormat(locale, { month });
    for (let i = 0; i < 12; i++) {
      const at = new Date(2026, i, 1);
      for (const part of [...beside.formatToParts(at), ...alone.formatToParts(at)]) {
        if (part.type === "month") months.set(nameKey(part.value), i);
        else if (part.type === "literal") for (const word of plain(part.value).split(" ")) if (word) joins.add(word);
      }
    }
    // 2026-06-01 is a Monday.
    const weekday = new Intl.DateTimeFormat(locale, { weekday: month });
    for (let i = 0; i < 7; i++) weekdays.set(nameKey(weekday.format(new Date(2026, 5, 1 + i))), i);
  }

  const parts = date.formatToParts(new Date()).map((p) => p.type);
  return {
    names: { months, weekdays },
    joins,
    order: parts.indexOf("day") < parts.indexOf("month") ? "day-month" : "month-day",
    day(text) {
      const typed = plain(text);
      const year = /(?<!\d)\d{4}(?!\d)/.exec(typed);
      if (!year) return null;
      const near = Number(year[0]) - apart;
      // A year counted otherwise begins and ends inside ours, and may be shorter.
      for (const by of apart === 0 ? [0] : [0, -1, 1, -2, 2]) {
        const day = near + by >= 1000 && near + by <= 9999 ? daysOf(near + by).get(typed) : undefined;
        if (day) return day;
      }
      return null;
    },
    monthDay: (text) => (/\p{Nd}/u.test(text) ? (briefDays().get(plain(text)) ?? null) : null),
    time(text) {
      const typed = even(text);
      const numbers = [...typed.matchAll(/\d+/g)].slice(-2).map((m) => Number(m[0]));
      const [hour, minute] = numbers;
      if (hour === undefined || minute === undefined || hour > 23 || minute > 59) return null;
      for (const h of [hour, hour + 12, hour - 12]) {
        if (h < 0 || h > 23) continue;
        const shown = even(clock.format(new Date(2000, 0, 1, h, minute)));
        const before = typed.slice(0, -shown.length);
        // Behind a space or a comma: the "10.26" of "2.10.26" is no time.
        if (typed.endsWith(shown) && /[\s,،、]$/u.test(before)) return { at: `${String(h).padStart(2, "0")}:${String(minute).padStart(2, "0")}`, rest: before.replace(/[\s,،、]+$/u, "") };
      }
      return null;
    },
  };
}
