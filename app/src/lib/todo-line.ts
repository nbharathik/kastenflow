// A to-do as it is typed on one line: "Call Anna friday 3pm". The day at its
// end in words is read and stored as `@2026-10-02 15:00`; everything before it
// is what there is to do. Nothing is taken from the middle, and where the words
// before the day need it ("a gift for Sunday"), the line stays as it was typed.

import { addDays, dateOf, daysInMonth, isoDay } from "./dates";
import { dueAt, isRealDay, timeAfter } from "./due";
import { parseWhen, type WhenOptions } from "./natural-date";
import { nextDay, repeatOf, type Repeat } from "./repeat";

export interface TodoLine {
  /** What there is to do, without the words of its day. */
  text: string;
  /** `YYYY-MM-DD`, or null when the line names no day at its end. */
  day: string | null;
  /** `HH:MM` on 24 hours, when one was typed with the day. */
  time: string | null;
  /** Where in the typed line the words of the day begin; its length when there are none. */
  at: number;
}

/** The most words a day and a time take: "at 3pm on the day after tomorrow". */
const MOST_WORDS = 8;
/** Words that lead into a day and go with it. */
const LEADS = /(?:^|\s)(?:on|by|due)$/i;
/** Words that would be left hanging, or that make the day part of what is said. */
const HOLDS = /(?:^|\s)(?:the|an?|some|my|our|your|his|her|their|for|from|of|to|till|until|since|before|after|about|than|and|or|vs|in|every\s\S+|each|last|black|cyber|good|easter|[-–—&+/])$/i;
/** The start of "tomorrow", "today" or "yesterday" is a name or an answer more often than a day; "now" is no day. */
const UNSURE = /\b(?:toda?|tomo?r?|yes|yest\w*|now)\b/i;
const MARKED = /(?:^|\s)@(\d{4}-\d{2}-\d{2})([ \t]+\d{1,2}:\d{2})?$/;

/** Whether there is something to do in `text`, not only a day or tags. */
const says = (text: string) => text.split(/\s+/).some((word) => !word.startsWith("#") && /[\p{L}\p{N}]/u.test(word));

/** The first day a rule falls on, today counted: a to-do that starts now does not skip its first turn. */
function firstDay(repeat: Repeat, today: string): string {
  if (repeat.unit === "weekdays") {
    for (let day = today; ; day = addDays(day, 1)) if (repeat.on.includes((dateOf(day).getDay() + 6) % 7)) return day;
  }
  if (repeat.unit !== "months" || repeat.on === null) return today;
  const own = Math.min(repeat.on, daysInMonth(Number(today.slice(0, 4)), Number(today.slice(5, 7))));
  const inThis = `${today.slice(0, 8)}${String(own).padStart(2, "0")}`;
  return inThis >= today ? inThis : nextDay(repeat.every % 12 === 0 ? repeat : { ...repeat, every: 1 }, null, today);
}

/** What `text` says as a to-do. A line that ends in a rule ("every monday") keeps its words and gets its first day. */
export function readTodoLine(text: string, opts: Pick<WhenOptions, "now" | "weekStart"> = {}): TodoLine {
  const end = text.trimEnd();
  const now = opts.now ?? new Date();
  const today = isoDay(now);
  const none: TodoLine = { text: text.trim(), day: null, time: null, at: end.length };

  // A day written as it is stored is read as it stands.
  const marked = MARKED.exec(end);
  if (marked && isRealDay(marked[1]!) && dueAt(end.slice(0, marked.index)) === null) {
    const [before, time] = [end.slice(0, marked.index).trim(), marked[2] ? timeAfter(marked[2]) : null];
    if (says(before) && (time !== null || !marked[2])) return { text: before, day: marked[1]!, time, at: marked.index + marked[0].indexOf("@") };
  }
  if (dueAt(end)) return none;

  const rule = repeatOf(end);
  if (rule) return { ...none, day: firstDay(rule, today) };

  // The longest end that is a day wins: "next friday" before "friday".
  const starts = [...end.matchAll(/\S+/g)].map((word) => word.index).slice(-MOST_WORDS);
  for (const start of starts) {
    const words = end.slice(start);
    const before = end.slice(0, start).trimEnd();
    const when = UNSURE.test(words) ? null : parseWhen(words, { ...opts, now });
    if (!when) continue;
    // "every monday 9am": the time stands behind the rule, and the rule says the day.
    if (!when.dated) {
      const its = repeatOf(before);
      if (its) return { text: before.trim(), day: firstDay(its, today), time: when.time, at: start };
      continue;
    }
    // A day that is over is what the line is about, not when to do it.
    if (when.day < today) return none;
    let at = start;
    for (let lead = LEADS.exec(end.slice(0, at).trimEnd()); lead; lead = LEADS.exec(end.slice(0, at).trimEnd())) at = lead.index + lead[0].search(/\S/);
    const rest = end.slice(0, at).trimEnd();
    // "every monday" with a time behind it is met again without its weekday.
    if (/(?:^|\s)every$/i.test(rest)) continue;
    if ((HOLDS.test(rest) && !repeatOf(rest)) || !says(rest)) return none;
    const left = rest.replace(/[\s,;:]+$/, "");
    // "monday, friday" are two days: nobody can tell which is meant.
    if (/,$/.test(rest) && parseWhen(left.split(/[\s,]+/).at(-1) ?? "", { ...opts, now })?.dated) return none;
    return { text: left.trim(), day: when.day, time: when.time, at };
  }
  return none;
}

/** The line as a to-do keeps it: the day behind its words, `@2026-10-02 15:00`. */
export const todoMarkdown = ({ text, day, time }: Pick<TodoLine, "text" | "day" | "time">): string => (day ? `${text} @${day}${time ? ` ${time}` : ""}` : text);
