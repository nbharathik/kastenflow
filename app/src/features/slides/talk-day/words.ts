// What is said of a talk: how far off it is, whether it fits its time, when it was rehearsed.

import type { HandIn, TalkDay } from "@kasten-slides/wasm";

import { dateOf, daysBetween, isoDay, longDay, mentionDay } from "../../../lib/dates";

const CLOCK = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "long" });

export const minutesWords = (minutes: number): string => (minutes === 1 ? "1 minute" : `${minutes.toLocaleString()} minutes`);

/** "10:00" as the person's own clock writes it. */
export function clockWords(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  return CLOCK.format(new Date(2000, 0, 1, hour, minute));
}

/** "today", "tomorrow", "in 3 days", "yesterday", "4 days ago". */
export function awayWords(day: string, today: string): string {
  const days = daysBetween(today, day);
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  if (days === -1) return "yesterday";
  return days > 0 ? `in ${days.toLocaleString()} days` : `${(-days).toLocaleString()} days ago`;
}

/** When and where: "Friday, 9 October 2026, 10:00, 15 minutes, Room 4, for the committee". */
export function talkWords(talk: Partial<TalkDay>): string {
  return [talk.day && longDay(talk.day), talk.time && clockWords(talk.time), talk.minutes && minutesWords(talk.minutes), talk.place, talk.audience && `for ${talk.audience}`].filter(Boolean).join(", ");
}

/** The same in short, beside "in 3 days": "Fri, Oct 9, 10:00, Room 4". Today and tomorrow need no date. */
export function placeWords(talk: TalkDay, today: string): string {
  const near = Math.abs(daysBetween(today, talk.day)) <= 1;
  return [!near && mentionDay(talk.day, today), talk.time && clockWords(talk.time), talk.place, talk.audience && `for ${talk.audience}`].filter(Boolean).join(", ");
}

export interface LengthSaid {
  text: string;
  /** It does not fit the time there is. */
  over: boolean;
}

/** How a talk of about `takes` minutes stands against the `given` ones. Null when nothing is known of it. */
export function lengthWords(takes: number | null, given: number | null | undefined): LengthSaid | null {
  if (takes === null) return given ? { text: `${minutesWords(given)} to fill`, over: false } : null;
  if (!given) return { text: `About ${minutesWords(takes)}`, over: false };
  if (takes > given) return { text: `${minutesWords(takes - given)} too long`, over: true };
  if (takes === given) return { text: `Fits its ${minutesWords(given)}`, over: false };
  return { text: `${minutesWords(given - takes)} to spare`, over: false };
}

/** "Rehearsed on Tuesday, 17 minutes"; within a week by its weekday. */
export function rehearsedWords(run: { at: number; ms: number } | null, today: string): string {
  if (!run) return "Not rehearsed yet";
  const day = isoDay(new Date(run.at));
  const ago = daysBetween(day, today);
  const when = ago <= 0 ? "today" : ago === 1 ? "yesterday" : ago < 7 ? `on ${WEEKDAY.format(dateOf(day))}` : `on ${mentionDay(day, today)}`;
  return `Rehearsed ${when}, ${run.ms < 60_000 ? "less than a minute" : minutesWords(Math.round(run.ms / 60_000))}`;
}

/** What the check still finds, on one line: the first `most`, and how many more there are. */
export function findingsWords(found: readonly string[], most = 3): string {
  const shown = found.slice(0, most).map((words, i) => (i === 0 ? words : words.charAt(0).toLowerCase() + words.slice(1)));
  const more = found.length - shown.length;
  return [...shown, ...(more > 0 ? [`${more} more ${more === 1 ? "thing" : "things"}`] : [])].join(", ");
}

/** The name a kept version gets: "Given Friday, 9 October 2026, Room 4". */
export const givenName = (talk: TalkDay): string => ["Given " + longDay(talk.day), talk.place, talk.audience && `for ${talk.audience}`].filter(Boolean).join(", ");

/** What is said of the file somebody asked for: what is asked, then that it was made, then that the deck went on since. `mark` is the deck as it is now, when that is known. */
export function handInWords(asked: HandIn, today: string, mark: string | null): string {
  if (asked.at) {
    const made = new Date(asked.at);
    const when = Number.isNaN(made.getTime()) ? "" : ` on ${longDay(isoDay(made))}`;
    return asked.mark && mark && asked.mark !== mark ? `${asked.file} was handed in${when}, changed since` : `${asked.file} was handed in${when}`;
  }
  if (!asked.by) return `${asked.file} to hand in`;
  const late = daysBetween(today, asked.by) < 0;
  return `${asked.file} to hand in ${late ? "was due" : "by"} ${longDay(asked.by)}, ${awayWords(asked.by, today)}`;
}
