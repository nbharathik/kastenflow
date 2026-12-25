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

const TH = ["th", "st", "nd", "rd"];

/** From a rule's "every" to its last word, for the rules that go by the month. The rule is the last one in a text. */
export const EVERY_MONTHS = /^.*(?<!\S)every\s(?:\S+\s+)?(?:month|year)s?(?=[\s,]|$)/isu;

/** What is written after "every month" or "every year" in the words of a
 * to-do that is on its own day `own`, when it comes back on `day` in a month
 * too short for that: the 31st is not the 28th for ever after a February.
 * Null when nothing is; `at` is where in `text`. */
export function ownDayWords(text: string, day: string, own: number | null): { at: number; words: string } | null {
  if (own === null || Number(day.slice(8, 10)) >= own) return null;
  const repeat = repeatOf(text);
  if (repeat?.unit !== "months" || repeat.on !== null) return null;
  const found = EVERY_MONTHS.exec(text);
  return found && { at: found[0].length, words: ` on the ${own}${(own < 20 || own > 23) && own !== 31 ? "th" : TH[own % 10]}` };
}

/** The to-do `text` as it comes back on `day`, with its own day of the month written out where that month is too short. */
function moved(text: string, day: string, own: number | null): string | null {
  const said = ownDayWords(text, day, own);
  return withDay(said ? text.slice(0, said.at) + said.words + text.slice(said.at) : text, day);
}

/** The day of the month a to-do says it is on, where a month can be too short for it. */
function dayItSays(text: string): number | null {
  const repeat = repeatOf(text);
  return repeat?.unit === "months" && repeat.on !== null && repeat.on > 28 ? repeat.on : null;
}

/** Whether two to-dos are the same but for their day, and the day of the month one of them says. */
function alike(a: string, b: string): boolean {
  // Any day will do that is too early in its month to be on time.
  const [day, ofA, ofB] = ["2000-01-01", dayItSays(a), dayItSays(b)];
  return moved(a, day, ofB) === moved(b, day, ofA);
}

/** The day of the month a to-do due on `due`, or else ticked on `today`, is on by itself. */
export const ownDay = (due: string | null, today: string) => Number((due ?? today).slice(8, 10));

/** The same for a next one that stands there: from what it says, where a short month made it do so. */
export const ownDayOf = (due: string | null, next: string): number | null => (dayItSays(next) === null ? null : due === null ? dayItSays(next) : ownDay(due, due));

/** Whether the to-do `text`, coming back on `day`, goes on already in the
 * to-dos `under` it, in their order: one like it is open, or stands on `day`
 * or later. Ticking an old one again starts no second row. */
export function goesOn(text: string, day: string, under: Iterable<{ text: string; done: boolean }>): boolean {
  const due = dueAt(text)?.day ?? "";
  for (const other of under) {
    const its = dueAt(other.text)?.day;
    if (its === undefined || !alike(text, other.text)) return false;
    if ((its > due && !other.done) || its >= day) return true;
  }
  return false;
}

/** The to-do that comes after one that was ticked. */
export interface NextTask {
  /** Its line in the new body, from 0. */
  line: number;
  due: string;
  at?: string;
}

/** A body with a to-do ticked or unticked, and what came of it. */
export interface Ticked {
  body: string;
  /** The next one, when ticking wrote it. */
  next: NextTask | null;
  /** Whether unticking took the next one back. */
  takenBack: boolean;
}

const bare = (line: string) => line.replace(/\r?\n$/, "");

/** How wide a line's indent is; a tab goes to the next fourth column. */
function indentOf(line: string): number {
  let at = 0;
  for (const c of line) {
    if (c === " ") at += 1;
    else if (c === "\t") at = Math.floor(at / 4) * 4 + 4;
    else break;
  }
  return at;
}

/** Whether a line of text right under a list item, not indented, still belongs to its paragraph. */
const runsOn = (line: string) => !/^\s*(?:$|\d+[.)](?:\s|$)|\+(?:\s|$)|[#>|<`~$\-*_=])/.test(line);

/** The line after the last one of the item on `at`: what is nested in it goes with it, blank lines behind it do not. */
function endOf(lines: readonly string[], at: number): number {
  const own = indentOf(lines[at]!);
  let end = at + 1;
  let blank = false;
  for (let i = at + 1; i < lines.length; i++) {
    const line = bare(lines[i]!);
    if (line.trim() === "") blank = true;
    else if (indentOf(line) > own || (!blank && runsOn(line))) {
      end = i + 1;
      blank = false;
    } else break;
  }
  return end;
}

const BOX = /^(.*?)\[([ xX])\]/;
/** The text of a to-do's line behind its check box. */
const textAt = (line: string) => bare(line).replace(BOX, "");
const withBox = (line: string, done: boolean) => line.replace(BOX, `$1[${done ? "x" : " "}]`);

/** One to-do of a body, as `tasksIn` finds it. */
interface TaskLine {
  line: number;
  done: boolean;
}

/** The item on lines `at..end` as it comes back on `day`: open, with
 * everything nested in it open too. A nested to-do that already wrote its own
 * next one is left behind. */
function copyFor(lines: readonly string[], tasks: readonly TaskLine[], at: number, end: number, day: string, own: number | null): string[] {
  const line = lines[at]!;
  const text = textAt(line);
  const head = withBox(bare(line), false).slice(0, bare(line).length - text.length);
  const out = [head + moved(text, day, own)! + line.slice(bare(line).length)];
  for (let i = at + 1; i < end; i++) {
    const nested = lines[i]!;
    if (!tasks.some((t) => t.line === i && t.done)) out.push(nested);
    else if (repeatOf(textAt(nested)) === null) out.push(withBox(nested, false));
    else i = Math.min(endOf(lines, i), end) - 1;
  }
  return out;
}

/** The to-dos under the one on `line`, one after the other, as deep in the list as it is. */
function* tasksUnder(lines: readonly string[], tasks: readonly TaskLine[], line: number, end: number): Generator<{ text: string; done: boolean }> {
  for (let at = end; ; at = endOf(lines, at)) {
    const task = tasks.find((t) => t.line === at);
    if (!task || indentOf(lines[at]!) !== indentOf(lines[line]!)) return;
    yield { text: textAt(lines[at]!), done: task.done };
  }
}

/** `body` with the to-do on `line` (from 0) ticked or unticked, and the next
 * one written or taken back when it repeats; every other byte stays. `tasks`
 * are the body's to-dos. Null when `line` is no to-do or is so already. */
export function tickBody(body: string, tasks: readonly TaskLine[], line: number, done: boolean, today: string): Ticked | null {
  if (!tasks.some((t) => t.line === line && t.done !== done)) return null;
  const lines = body.split(/(?<=\n)/);
  const text = textAt(lines[line]!);
  const end = endOf(lines, line);
  const join = (own: readonly string[], from: number) => [...lines.slice(0, line), withBox(lines[line]!, done), ...lines.slice(line + 1, end), ...own, ...lines.slice(from)].join("");
  const repeat = repeatOf(text);
  if (!repeat) return { body: join([], end), next: null, takenBack: false };
  const due = dueAt(text);
  if (done) {
    const day = nextDay(repeat, due?.day ?? null, today);
    if (goesOn(text, day, tasksUnder(lines, tasks, line, end))) return { body: join([], end), next: null, takenBack: false };
    const own = copyFor(lines, tasks, line, end, day, ownDay(due?.day ?? null, today));
    // A list that ends the file without a line end keeps ending so.
    if (!lines[end - 1]!.endsWith("\n")) own[0] = (body.includes("\r\n") ? "\r\n" : "\n") + own[0];
    return { body: join(own, end), next: { line: end, due: day, ...(due?.at ? { at: due.at } : {}) }, takenBack: false };
  }
  // The one ticking wrote stands right under it, as it was written.
  const there = tasks.find((t) => t.line === end && !t.done);
  const day = there && dueAt(textAt(lines[end]!))?.day;
  if (day && (!due || day > due.day)) {
    const own = copyFor(lines, tasks, line, end, day, ownDayOf(due?.day ?? null, textAt(lines[end]!)));
    const to = endOf(lines, end);
    if (own.length === to - end && own.every((l, i) => bare(l) === bare(lines[end + i]!))) {
      const back = join([], to);
      // The file ended without a line end; it does again.
      return { body: to === lines.length && !lines[to - 1]!.endsWith("\n") ? bare(back) : back, next: null, takenBack: true };
    }
  }
  return { body: join([], end), next: null, takenBack: false };
}
