// What was typed into a date field, read and said back: "2 oct", "tomorrow",
// "next friday 3pm", "in 3 weeks", "2026-10-02", a date as the field itself
// writes it, and in a filter the words that move with today ("this week").

import { addDays, dateOf, dayFrom, dayOf, longDay, movedValue, readableDate, stampDay } from "./dates";
import { DAY_WORD_LABELS, daySpan, dayWordOf } from "./day-words";
import { parseWhen } from "./natural-date";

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
}

export interface TypedDay {
  /** `YYYY-MM-DD`, with `THH:MM` when a time was typed, or a day-word. */
  value: string;
  /** What was understood, in full. */
  says: string;
}

const EN_MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const EN_DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

let names: Map<string, string> | null = null;

/** The reader's own names of months and weekdays, long and short, with the
 * English ones the parser knows: a field shows dates in their language. */
function localNames(): Map<string, string> {
  if (names) return names;
  names = new Map();
  for (const style of ["long", "short"] as const) {
    for (let i = 0; i < 12; i++) names.set(bareWord(new Date(2026, i, 1).toLocaleDateString(undefined, { day: "numeric", month: style }).replace(/\d+/g, "")), EN_MONTHS[i]!);
    // 2026-06-01 is a Monday.
    for (let i = 0; i < 7; i++) names.set(bareWord(new Date(2026, 5, 1 + i).toLocaleDateString(undefined, { weekday: style })), EN_DAYS[i]!);
  }
  return names;
}

const bareWord = (word: string) => word.toLowerCase().replace(/[.\s]/g, "");

const inEnglish = (text: string) => text.replace(/\p{L}[\p{L}\p{M}]*\.?/gu, (word) => localNames().get(bareWord(word)) ?? word).replace(/(\d)\.(?=\s|$)/g, "$1");

/** The day a word means now, in words: "This week, now 21 Dec 2026 to 27 Dec 2026". */
function wordSays(word: NonNullable<ReturnType<typeof dayWordOf>>, today: string, weekStart: number): string {
  const { from, to } = daySpan(word, today, weekStart);
  const label = DAY_WORD_LABELS[word];
  if (from === null) return `${label}, now before ${stampDay(addDays(to!, 1))}`;
  return `${label}, now ${from === to ? stampDay(from) : `${stampDay(from)} to ${stampDay(to)}`}`;
}

/** What `text` means, or null when it is no day that can be read. */
export function readTyped(text: string, { now = new Date(), weekStart = 1, words = false, time = false, past = false }: TypedOptions = {}): TypedDay | null {
  const word = words ? dayWordOf(text.replace(/\s+/g, " ")) : null;
  if (word) return { value: word, says: wordSays(word, dayFrom(0, now), weekStart) };
  // As typed first: a short local name may be another word in English.
  const when = parseWhen(text, { now, weekStart, past }) ?? parseWhen(inEnglish(text), { now, weekStart, past });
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
