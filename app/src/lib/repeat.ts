// To-dos that come back: `- [ ] Water the plants every monday @2026-12-28`.
// The rule is the plain words at the end of the to-do's line. Ticking such a
// to-do keeps the done line and writes the next one under it with its new
// day; unticking takes that next one back while nobody has touched it.
//
// Nothing is guessed: the words count only at the very end, where nothing but
// the to-do's day and `#tags` may follow, and only when every one of them is
// understood. "every Monday I am tired" is a sentence.
//
// This is the core's `repeat.rs` for the editor and the browser preview;
// `fixtures/days/repeat.json` holds the cases both are held to.

import { addDays, dateOf, daysBetween, daysInMonth } from "./dates";
import { dueAt, isRealDay, timeAfter } from "./due";

/** How often a to-do comes back: every so many days or weeks (on its own
 * weekday), on weekdays (0 Monday to 6 Sunday) every so many weeks, or every
 * so many months on a day of the month (31 is the last), its own when null. */
export type Repeat = { unit: "days"; every: number } | { unit: "weeks"; every: number } | { unit: "weekdays"; every: number; on: number[] } | { unit: "months"; every: number; on: number | null };

const WEEKDAYS = ["mon|monday", "tue|tues|tuesday", "wed|weds|wednesday", "thu|thur|thurs|thursday", "fri|friday", "sat|saturday", "sun|sunday"].map((names) => names.split("|"));

/** `monday`, `monday and thursday`, `mon, wed and fri`: every word a weekday. */
function weekdaysOf(words: readonly string[]): number[] | null {
  const found = new Set<number>();
  // Whether a weekday has to come next: after "and", and at the start.
  let wanted = true;
  for (const word of words) {
    if (word === "and") {
      if (wanted) return null;
      wanted = true;
      continue;
    }
    const comma = word.endsWith(",");
    const at = WEEKDAYS.findIndex((names) => names.includes(comma ? word.slice(0, -1) : word));
    if (!wanted || at < 0) return null;
    found.add(at);
    wanted = comma;
  }
  return wanted ? null : [...found].sort((a, b) => a - b);
}

/** `1st`, `15th`, `3`: a day of the month. */
function monthDay(word: string): number | null {
  const day = /^(\d{1,2})(?:st|nd|rd|th)?$/.exec(word);
  return day && Number(day[1]) >= 1 && Number(day[1]) <= 31 ? Number(day[1]) : null;
}

/** The rule the words after "every" say, all of them, in small letters. */
function ruleOf(all: readonly string[]): Repeat | null {
  const first = all[0];
  if (first === undefined) return null;
  const digits = /^\d{1,3}$/.test(first);
  const every = first === "other" ? 2 : digits ? Number(first) : 1;
  if (every < 1) return null;
  const words = first === "other" || digits ? all.slice(1) : all;
  const [unit, ...rest] = words;
  const alone = rest.length === 0;
  if (alone && unit === "weekday" && every === 1) return { unit: "weekdays", every, on: [0, 1, 2, 3, 4] };
  if (alone && (unit === "day" || unit === "days")) return { unit: "days", every };
  if (unit === "week" || unit === "weeks") {
    if (alone) return { unit: "weeks", every };
    const on = rest[0] === "on" ? weekdaysOf(rest.slice(1)) : null;
    return on && { unit: "weekdays", every, on };
  }
  if (unit === "month" || unit === "months") {
    if (alone) return { unit: "months", every, on: null };
    if (rest[0] !== "on" || rest[1] !== "the") return null;
    if (rest.length === 4 && rest[2] === "last" && rest[3] === "day") return { unit: "months", every, on: 31 };
    const on = rest.length === 3 ? monthDay(rest[2]!) : null;
    return on === null ? null : { unit: "months", every, on };
  }
  if (unit === "year" || unit === "years") {
    if (alone) return { unit: "months", every: every * 12, on: null };
    // "every year on the 29th": in the month it is in.
    const on = rest.length === 3 && rest[0] === "on" && rest[1] === "the" ? monthDay(rest[2]!) : null;
    return on === null ? null : { unit: "months", every: every * 12, on };
  }
  // "every 3 monday" is no English; "every other monday" is.
  const on = digits ? null : weekdaysOf(words);
  return on && { unit: "weekdays", every, on };
}

/** A day as a to-do names its own: `@2026-10-02`, `[[2026-10-02]]`, `📅2026-10-02`. */
function isDayMark(word: string | undefined): boolean {
  const day = /^(?:@|📅)(.*)$/u.exec(word ?? "")?.[1] ?? /^\[\[(.*)\]\]$/.exec(word ?? "")?.[1];
  return day !== undefined && isRealDay(day.split("|")[0]!);
}

const isClock = (word: string) => /^\d{1,2}:\d{2}$/.test(word) && timeAfter(` ${word}`) !== null;

/** How often the to-do `text` (its line without the check box, as written)
 * comes back; null when it does not say so at its end. */
export function repeatOf(text: string): Repeat | null {
  const words = text.split(/\s+/).filter(Boolean);
  // What may stand behind the rule: the to-do's day, its time, and tags.
  for (;;) {
    const last = words.at(-1);
    const before = words.at(-2);
    if (last === undefined) return null;
    if (isDayMark(last) || (last.length > 1 && last.startsWith("#"))) words.length -= 1;
    else if ((isClock(last) && isDayMark(before)) || (isRealDay(last) && before === "📅")) words.length -= 2;
    else break;
  }
  const lower = words.map((w) => w.toLowerCase());
  lower[lower.length - 1] = lower.at(-1)!.replace(/,$/, "");
  const at = lower.lastIndexOf("every");
  // "every monday" alone says nothing to do.
  if (at < 0 || !words.slice(0, at).some((w) => !isDayMark(w) && !w.startsWith("#") && /[\p{L}\p{N}]/u.test(w))) return null;
  return ruleOf(lower.slice(at + 1));
}

/** 0 Monday to 6 Sunday. */
const weekdayAt = (day: string) => (dateOf(day).getDay() + 6) % 7;

/** `day` in the month `months` after the one of `from`, the last one when that month is shorter. */
function inMonth(from: string, months: number, day: number): string {
  const count = Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)) - 1 + months;
  const [year, month] = [Math.floor(count / 12), (count % 12) + 1];
  const pad = (n: number, size = 2) => String(n).padStart(size, "0");
  return `${pad(year, 4)}-${pad(month)}-${pad(Math.min(day, daysInMonth(year, month)))}`;
}

/** The next day after `due`, counted from it, that is also after `today`: a
 * to-do ticked late does not come back in the past. */
export function nextDay(repeat: Repeat, due: string | null, today: string): string {
  const from = due ?? today;
  const past = from > today ? from : today;
  if (repeat.unit === "days" || repeat.unit === "weeks") {
    const every = repeat.every * (repeat.unit === "weeks" ? 7 : 1);
    return addDays(from, (Math.floor(daysBetween(from, past) / every) + 1) * every);
  }
  if (repeat.unit === "weekdays") {
    const monday = addDays(from, -weekdayAt(from));
    for (let day = addDays(past, 1); ; day = addDays(day, 1)) {
      if (repeat.on.includes(weekdayAt(day)) && Math.floor(daysBetween(monday, day) / 7) % repeat.every === 0) return day;
    }
  }
  const own = repeat.on ?? Number(from.slice(8, 10));
  const between = (Number(past.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(past.slice(5, 7)) - Number(from.slice(5, 7));
  for (let k = Math.floor(between / repeat.every); ; k++) {
    const day = inMonth(from, k * repeat.every, own);
    if (day > past) return day;
  }
}

/** The to-do `text` with its day set to `day`: the day it names is changed
 * where it stands, a time after it stays, and one without a day gets it at its
 * end. Null for a `day` that is not a day. */
export function withDay(text: string, day: string): string | null {
  if (!isRealDay(day)) return null;
  const old = dueAt(text)?.day;
  if (!old) return `${text.trimEnd()} @${day}`;
  for (const link of text.matchAll(/\[\[([^[]*?)\]\]/g)) {
    if (link.index > 0 && text[link.index - 1] === "\\") continue;
    if (link[1]!.split("|")[0]!.split("#")[0]!.trim() === old) return `${text.slice(0, link.index)}[[${day}]]${text.slice(link.index + link[0].length)}`;
  }
  const mark = text.indexOf(`@${old}`);
  const at = mark >= 0 ? mark + 1 : text.indexOf(old, text.indexOf("📅"));
  return text.slice(0, at) + day + text.slice(at + old.length);
}

/** The to-do `text` on `day` at `at` (`HH:MM`), or with null at no hour: only the words of its day and hour change. A 📅
 * day can have no hour, so with one it becomes an `@` day. Null for a day or an hour that is none. */
export function withDayAndTime(text: string, day: string, at: string | null): string | null {
  if (at !== null && timeAfter(` ${at}`) !== at) return null;
  const moved = withDay(text, day);
  if (moved === null) return null;
  const mark = new RegExp(`(?<!\\\\)\\[\\[\\s*${day}\\s*(?:[#|][^\\[\\]]*)?\\]\\]`).exec(moved) ?? new RegExp(`@${day}`).exec(moved);
  if (mark) {
    const end = mark.index + mark[0].length;
    const rest = moved.slice(end);
    return `${moved.slice(0, end)}${at === null ? "" : ` ${at}`}${timeAfter(rest) === null ? rest : rest.replace(/^[ \t]+\d{1,2}:\d{2}/, "")}`;
  }
  return at === null ? moved : moved.replace(new RegExp(`📅 ?${day}`, "u"), `@${day} ${at}`);
}

/** The to-do `text` without the day it names, and without the time after it. */
export function withoutDay(text: string): string {
  const old = dueAt(text)?.day;
  if (!old) return text;
  const marks = [new RegExp(`(?<!\\\\)\\[\\[\\s*${old}\\s*(?:[#|][^\\[\\]]*)?\\]\\]`), new RegExp(`@${old}`), new RegExp(`📅 ?${old}`)];
  for (const mark of marks) {
    const found = mark.exec(text);
    if (!found) continue;
    const rest = text.slice(found.index + found[0].length);
    const timed = !found[0].startsWith("📅") && timeAfter(rest) !== null;
    return `${text.slice(0, found.index).trimEnd()}${timed ? rest.replace(/^[ \t]+\d{1,2}:\d{2}/, "") : rest}`.trim();
  }
  return text;
}

/** What a list calls the to-do `text`: its words without its day, which the
 * list says beside them. One that is only a day keeps it. */
export const todoName = (text: string): string => withoutDay(text) || text;

/** What a list calls the to-do in its row. The lists have its words without the marks of links, so a day written as a link
 * (`[[2026-10-07]] 09:00`) is a bare day there, and goes as well. */
export function rowName({ text, due }: { text: string; due: string | null }): string {
  if (due === null || dueAt(text)) return todoName(text);
  const bare = new RegExp(`(?<![\\p{L}\\p{N}-])${due}(?![\\p{L}\\p{N}-])`, "u").exec(text);
  if (!bare) return text;
  const rest = text.slice(bare.index + due.length);
  const left = `${text.slice(0, bare.index).trimEnd()}${timeAfter(rest) !== null ? rest.replace(/^[ \t]+\d{1,2}:\d{2}/, "") : rest}`.trim();
  return left || text;
}
