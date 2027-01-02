// Days as Kasten names them: YYYY-MM-DD in local time, the journal's file names.

// Formatters made once: toLocaleDateString makes one per call, which is slow
// across the thousands of journal titles the palette and sidebar show.
const LONG_DAY = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
/** How a day and a time of day are written; `own-days.ts` reads the same back. */
export const DATE_STYLE = { day: "numeric", month: "short", year: "numeric" } as const;
export const CLOCK_STYLE = { hour: "numeric", minute: "2-digit" } as const;
const SHORT_DATE = new Intl.DateTimeFormat(undefined, DATE_STYLE);

export function isoDay(date: Date): string {
  const pad = (n: number, size = 2) => String(n).padStart(size, "0");
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Today, or `offset` days from it. */
export function dayFrom(offset = 0, now = new Date()): string {
  return isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
}

/** Whether year, month (1-12) and day name a day that exists, leap years included. */
export function isRealDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day) || month < 1 || month > 12 || day < 1) return false;
  return day <= daysInMonth(year, month);
}

/** How many days `month` (1-12) of `year` has. */
export function daysInMonth(year: number, month: number): number {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Whether `value` is `YYYY-MM-DD` and a day that exists on the calendar:
 * `2026-13-45` and `2026-02-29` are not. */
export function isDay(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match !== null && isRealDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

/** `day` moved by `days`. */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  // setFullYear, as the Date constructor reads years 0 to 99 as 1900 to 1999.
  const date = new Date(2000, 0, 1);
  date.setFullYear(y!, m! - 1, d! + days);
  return isoDay(date);
}

/** A day as a local date at midnight; setFullYear, as the Date constructor
 * reads years 0 to 99 as 1900 to 1999. */
export function dateOf(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(2000, 0, 1);
  date.setFullYear(y!, m! - 1, d!);
  return date;
}

/** The first day of the week holding `date`, as the week starts on
 * `weekStart`: 1 Monday, 0 Sunday, 6 Saturday. */
export function startOfWeek(date: Date, weekStart: number): Date {
  const shift = (date.getDay() - weekStart + 7) % 7;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - shift);
}

const utcDay = (day: string) => Date.parse(`${day.slice(0, 10)}T00:00:00Z`);

/** Whole days from `from` to `to` (negative when `to` comes first), whatever
 * the clocks do in between. */
export const daysBetween = (from: string, to: string) => Math.round((utcDay(to) - utcDay(from)) / 86_400_000);

const SHORT_DAY = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" });

/** "Wed, Sep 23" for 2026-09-23. */
export function shortDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return SHORT_DAY.format(new Date(y, m - 1, d));
}

const BRIEF = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const BRIEF_YEAR = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const NEAR = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

/** Days within which a day of the year before or after is clear without its year: in January "Dec 28" is the one just gone. */
const CLEAR = 100;

/** Whether `day` has to say its year, seen from `today`; always where there is no `today`. */
const saysYear = (day: string, today: string): boolean => day.slice(0, 4) !== today.slice(0, 4) && !(Math.abs(daysBetween(today, day)) <= CLEAR);

/** "Today", "Tomorrow", "Yesterday"; else "Oct 2", with the year when it is another one and not near. */
export function nearDay(day: string, today: string): string {
  const offset = daysBetween(today, day);
  if (Math.abs(offset) > 1) return (saysYear(day, today) ? BRIEF_YEAR : BRIEF).format(dateOf(day));
  const words = NEAR.format(offset, "day");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "short" });

/** As `nearDay`, with the weekday for the days of the week ahead: "Today", "Tomorrow", "Fri", "Oct 2". */
export function soonDay(day: string, today: string): string {
  const offset = daysBetween(today, day);
  return offset > 1 && offset < 7 ? WEEKDAY.format(dateOf(day)) : nearDay(day, today);
}

const SHORT_DAY_YEAR = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", year: "numeric" });

/** A day as it reads in a sentence: "Today", "Tomorrow", "Yesterday", else "Wed, Sep 23", with the year as `nearDay` has it. */
export function mentionDay(day: string, today = dayFrom()): string {
  if (Math.abs(daysBetween(today, day)) <= 1) return nearDay(day, today);
  return (saysYear(day, today) ? SHORT_DAY_YEAR : SHORT_DAY).format(dateOf(day));
}

/** A day named in a text, as a page has it: `@2027-01-09`. */
export const AT_DAY = /(?<![^\s(])@(\d{4}-\d{2}-\d{2})(?![\p{L}\p{N}_/-])/gu;

/** A piece of a page as a list or a card shows it: its `@2027-01-09` in words, as on the page. Without a `today` (an empty one) with the
 * weekday and the year, for what is kept and read another day. */
export const daysInWords = (text: string, today?: string): string => (text.includes("@") ? text.replace(AT_DAY, (mark, day: string) => (isDay(day) ? mentionDay(day, today) : mark)) : text);

/** What a `[[title|alias]]` reads as: its own words, else the day it names, else the title. */
export const linkWords = (title: string, alias = "", today?: string): string => alias.trim() || (isDay(title.trim()) ? mentionDay(title.trim(), today) : title.trim());

/** When a to-do in a list is due: "Today 14:30", "Tomorrow", else "Sat, Dec 26, 14:30",
 * with the year as `nearDay` has it. `at` is its time, `HH:MM`, if it has one. */
export function dueWords(day: string, today: string, at?: string | null): string {
  const words = mentionDay(day, today);
  if (!at) return words;
  return Math.abs(daysBetween(today, day)) <= 1 ? `${words} ${at}` : `${words}, ${at}`;
}

/** The same where there is little room: "Today 14:30", "Fri 14:30", "Oct 2, 14:30". */
export function dueBrief(day: string, today: string, at?: string | null): string {
  const words = soonDay(day, today);
  if (!at) return words;
  const offset = daysBetween(today, day);
  return offset >= -1 && offset < 7 ? `${words} ${at}` : `${words}, ${at}`;
}

/** "Sep 23 to Nov 28", with the years when one of them needs its own. */
export function daySpan(from: string, to: string, today = isoDay(new Date())): string {
  const years = [from, to].some((day) => saysYear(day, today));
  return [from, to].map((day) => (years ? BRIEF_YEAR : BRIEF).format(dateOf(day))).join(" to ");
}

/** "Thursday, 24 September 2026" for a YYYY-MM-DD day. */
export function longDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return LONG_DAY.format(new Date(y, m - 1, d));
}

const STAMP = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T ](.*)$)/i;

/** The day a value names, `YYYY-MM-DD`: the day it was where it was written,
 * as a stamp's first ten letters say. A stamp in UTC (ending in `Z`) does not
 * say where, so it is the day it was here, as is a number, which is
 * milliseconds. Null for anything that is not a day on the calendar. The
 * core reads the same (`kasten_core::days::day_of`); `fixtures/days/` holds
 * the cases both are held to. */
export function dayOf(value: unknown): string | null {
  if (typeof value === "number") return Number.isFinite(value) ? isoDay(new Date(value)) : null;
  if (typeof value !== "string") return null;
  const text = value.trim();
  const match = STAMP.exec(text);
  if (!match || !isRealDate(Number(match[1]), Number(match[2]), Number(match[3]))) return null;
  if (match[4] && /z$/i.test(match[4])) {
    const millis = Date.parse(text.replace(" ", "T").toUpperCase());
    if (!Number.isNaN(millis)) return isoDay(new Date(millis));
  }
  return text.slice(0, 10);
}

/** A date value moved to `day`, keeping any time after the date. */
export function movedValue(value: unknown, day: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!dayOf(text)) return day;
  const moved = day + text.slice(10);
  // A time in UTC may fall on the day before or after here.
  const lands = dayOf(moved) ?? day;
  return lands === day ? moved : addDays(day, daysBetween(lands, day)) + text.slice(10);
}

/** A stamp as a moment in milliseconds, for putting stamps in order; a day
 * alone is its midnight here. Null for text that is none. */
export function momentOf(stamp: string | null | undefined): number | null {
  const text = stamp?.trim();
  if (!text) return null;
  if (isDay(text)) return dateOf(text).getTime();
  const millis = Date.parse(text);
  return Number.isNaN(millis) ? null : millis;
}

/** "24 Sep 2026" for a time stamp, a moment or a day; "" for what names no day. */
export function stampDay(value: unknown): string {
  const day = dayOf(value);
  return day ? SHORT_DATE.format(dateOf(day)) : "";
}

const TIME = new Intl.DateTimeFormat(undefined, CLOCK_STYLE);

/** How every view writes a date a note holds: "2 Oct 2026", with the time when
 * it has one; odd text as written. */
export function readableDate(value: unknown): string {
  if (value === null || value === undefined || value === "") return "";
  const text = stampDay(value);
  if (!text || typeof value !== "string") return text || String(value).trim();
  const raw = value.trim();
  const time = /^.{10}[T ](\d{2}):(\d{2})/i.exec(raw);
  if (!time || Number(time[1]) > 23 || Number(time[2]) > 59) return text;
  // The clock as written; one in UTC says the time it was here.
  const at = /z$/i.test(raw) ? new Date(momentOf(raw) ?? 0) : new Date(2000, 0, 1, Number(time[1]), Number(time[2]));
  return `${text}, ${TIME.format(at)}`;
}

/** "just now", "5 minutes ago", "yesterday", "3 days ago", or a date. Days are
 * counted on the calendar: what was at 23:00 is yesterday at 01:00. */
export function relativeTime(millis: number, now = Date.now()): string {
  const seconds = Math.round((now - millis) / 1000);
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const days = daysBetween(isoDay(new Date(millis)), isoDay(new Date(now)));
  const hours = Math.round(minutes / 60);
  // Shortly after midnight, an hour ago is still an hour ago.
  if (days <= 0 || hours < 6) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return SHORT_DATE.format(new Date(millis));
}
