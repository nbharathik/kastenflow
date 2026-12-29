// What was typed into a date field, read and said back: "2 oct", "tomorrow",
// "next friday 3pm", "in 3 weeks", "2026-10-02", a date as the field itself
// writes it, and in a filter the words that move with today ("this week").

import { addDays, dateOf, dayFrom, dayOf, longDay, movedValue, readableDate, stampDay } from "./dates";
import { DAY_WORD_LABELS, daySpan, dayWordOf } from "./day-words";
import { parseWhen, yearlessDay, type When, type WhenOptions } from "./natural-date";
import { nameKey, ownDays, type OwnDays } from "./own-days";

export interface TypedOptions {
  now?: Date;
  /** The day weeks start on: 1 Monday, 0 Sunday, 6 Saturday. */
  weekStart?: number;
  /** Takes the words that move with today, for filters. */
  words?: boolean;
  /** Takes a time after the day. */
  time?: boolean;
  /** "1 sep" is the last one, not the next: for a day something was made. */
  past?: boolean;
  /** With `past`: the first one on or after this day where the last one falls before it, for the end of a range. */
  after?: string | null;
  /** Reads days as another language writes them, for tests; the reader's own by default. */
  own?: OwnDays;
}

export interface TypedDay {
  /** `YYYY-MM-DD`, with `THH:MM` when a time was typed, or a day-word. */
  value: string;
  /** What was understood, in full. */
  says: string;
}

const EN_MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const EN_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

let reader: OwnDays | null = null;
/** The reader's own language, looked up when the first day is typed. */
const own = () => (reader ??= ownDays());

/** `text` with the reader's names of months and weekdays, long and short, in
 * the English the parser knows, and without what only joins a date together. */
export function inEnglish(text: string, { names, joins }: OwnDays): string {
  // Where a month and a weekday are both "mar", the month is the one with a number.
  const numbered = /\p{Nd}/u.test(text);
  const word = (typed: string) => {
    const key = nameKey(typed);
    const month = EN_MONTHS[names.months.get(key) ?? -1];
    const weekday = EN_DAYS[names.weekdays.get(key) ?? -1];
    return (numbered ? (month ?? weekday) : (weekday ?? month)) ?? (joins.has(key) ? "" : typed);
  };
  return text
    .replace(/\p{L}[\p{L}\p{M}]*(?:-\p{L}[\p{L}\p{M}]*)*\.?/gu, word)
    .replace(/(\d)\.(?=\s|$)/g, "$1")
    .trim();
}

/** The day a word means now, in words: "This week, now 21 Dec 2026 to 27 Dec 2026". */
function wordSays(word: NonNullable<ReturnType<typeof dayWordOf>>, today: string, weekStart: number): string {
  const { from, to } = daySpan(word, today, weekStart);
  const label = DAY_WORD_LABELS[word];
  if (from === null) return `${label}, now before ${stampDay(addDays(to!, 1))}`;
  return `${label}, now ${from === to ? stampDay(from) : `${stampDay(from)} to ${stampDay(to)}`}`;
}

/** What `text` means, or null when it is no day that can be read. */
export function readTyped(text: string, { now = new Date(), weekStart = 1, words = false, time = false, past = false, after = null, own: reads = own() }: TypedOptions = {}): TypedDay | null {
  const word = words ? dayWordOf(text.replace(/\s+/g, " ")) : null;
  if (word) return { value: word, says: wordSays(word, dayFrom(0, now), weekStart) };
  const options: WhenOptions = { now, weekStart, past, after, digits: reads.order };
  const read = (typed: string): When | null => {
    // As the field writes a day itself, then as typed (a short local name may be another word in English).
    const brief = reads.monthDay(typed);
    const day = reads.day(typed) ?? (brief && yearlessDay(brief.month, brief.day, options));
    return day ? { day, time: null, dated: true } : (parseWhen(typed, options) ?? parseWhen(inEnglish(typed, reads), options));
  };
  let when = read(text);
  if (!when) {
    const clock = reads.time(text);
    const on = clock && read(clock.rest);
    if (on && on.time === null) when = { ...on, time: clock.at };
  }
  // A time alone is not a day, nor is a day with a time one where no time is kept.
  if (!when || !when.dated || (when.time !== null && !time)) return null;
  if (when.time === null) return { value: when.day, says: longDay(when.day) };
  const at = new Date(dateOf(when.day));
  at.setHours(Number(when.time.slice(0, 2)), Number(when.time.slice(3)));
  return { value: `${when.day}T${when.time}`, says: `${longDay(when.day)}, ${at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}` };
}

/** What was typed over `value`. Another day keeps the time the value has, as
 * picking one does; the same day typed without its time takes the time away,
 * where one can be typed. */
export function typedOver(value: string, typed: TypedDay, time: boolean): TypedDay {
  const was = dayOf(value);
  const at = was && readableDate(value).slice(stampDay(value).length + 2);
  if (!at || dayOf(typed.value) !== typed.value || (time && was === typed.value)) return typed;
  return { value: movedValue(value, typed.value), says: `${typed.says}, ${at}` };
}

/** A value as the field shows it: "This week", "2 Oct 2026, 09:00", or as written. */
export function shownDay(value: string, words = false): string {
  const word = words ? dayWordOf(value) : null;
  return word ? DAY_WORD_LABELS[word] : readableDate(value);
}
