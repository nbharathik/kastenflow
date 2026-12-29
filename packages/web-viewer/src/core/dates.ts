// Days and times as notes write them, and as a person reads them.

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Whether `text` is a day that exists, written `2026-10-07`. */
export function isDay(text: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number) as [number, number, number];
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= (month === 2 && leap ? 29 : DAYS[month - 1]!);
}

/** The time of day directly after a day: ` 9:05` is "09:05". Nothing may be glued to it. */
export function timeAfter(text: string): string | undefined {
  const match = /^[ \t]+(\d{1,2}):(\d{2})(?![\p{L}\p{N}:])/u.exec(text);
  return match && Number(match[1]) <= 23 && Number(match[2]) <= 59 ? `${match[1]!.padStart(2, "0")}:${match[2]}` : undefined;
}

const two = (n: number) => String(n).padStart(2, "0");

/** The day of `date` where the person is. */
export const dayOf = (date: Date): string => `${String(date.getFullYear()).padStart(4, "0")}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

/**
 * The day a stamp in a note names: the day it was where it was written, as its
 * first ten letters say. A stamp in UTC (ending in `Z`) does not say where, so
 * it is the day it was here. Null for text that names no day on the calendar.
 * The desktop app reads the same; `fixtures/days/` holds the cases for both.
 */
export function dayOfStamp(stamp: string): string | null {
  const text = stamp.trim();
  const day = text.slice(0, 10);
  const rest = text.slice(10);
  if (!isDay(day) || !/^(?:$|[T ])/i.test(rest)) return null;
  if (/z$/i.test(rest)) {
    const millis = Date.parse(text.replace(" ", "T").toUpperCase());
    if (!Number.isNaN(millis)) return dayOf(new Date(millis));
  }
  return day;
}

/** `day` at noon where the person is, so that no change of clocks moves it to another day. */
export function noon(day: string): Date {
  // setFullYear, as the Date constructor reads years 0 to 99 as 1900 to 1999.
  const date = new Date(2000, 0, 1, 12);
  date.setFullYear(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)));
  return date;
}

export function addDays(day: string, n: number): string {
  const date = noon(day);
  date.setDate(date.getDate() + n);
  return dayOf(date);
}

/** How many days `to` lies after `from`. */
export const daysBetween = (from: string, to: string): number => Math.round((noon(to).getTime() - noon(from).getTime()) / 86_400_000);

/** A stamp as a moment in milliseconds, to put stamps in order; a day alone is its midnight here. 0 for text that is none. */
export function momentOf(stamp: string): number {
  const text = stamp.trim();
  return (isDay(text) ? noon(text).setHours(0) : Date.parse(text)) || 0;
}

/** Milliseconds until the day changes here, at least a second. */
export function msToMidnight(now: Date): number {
  return Math.max(1000, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime() - now.getTime());
}

/** A moment as notes keep it, in the person's own time with its distance from UTC: `2026-10-07T09:05:00+02:00`. */
export function localStamp(date: Date): string {
  const offset = -date.getTimezoneOffset();
  const zone = `${offset < 0 ? "-" : "+"}${two(Math.floor(Math.abs(offset) / 60))}:${two(Math.abs(offset) % 60)}`;
  return `${dayOf(date)}T${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}${zone}`;
}
