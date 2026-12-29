// How long it is to a day or a time, in the words a countdown shows.

import { dateOf, daysBetween, isDay, isoDay, longDay } from "../../../../lib/dates";

export interface Moment {
  day: string;
  /** Milliseconds; the day's midnight when no time was given. */
  at: number;
  timed: boolean;
  /** "Thursday 31 December 2026, 18:00", in the person's own way. */
  words: string;
}

const TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

/** The moment `2026-12-31` or `2026-12-31 18:00` is here; null when it is none. */
export function momentIn(text: string): Moment | null {
  const [, day = "", h, min] = /^(\d{4}-\d{2}-\d{2})(?:[T ]+(\d{1,2}):(\d{2})(?::\d{2})?)?$/.exec(text.trim()) ?? [];
  if (!isDay(day) || Number(h ?? 0) > 23 || Number(min ?? 0) > 59) return null;
  const date = dateOf(day);
  if (h === undefined) return { day, at: date.getTime(), timed: false, words: longDay(day) };
  date.setHours(Number(h), Number(min));
  return { day, at: date.getTime(), timed: true, words: `${longDay(day)}, ${TIME.format(date)}` };
}

const many = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "67 days", "5 h 12 min", "Today", "3 days ago", and whether the time has come. */
export function until(moment: Moment, now: number): { big: string; past: boolean } {
  const days = daysBetween(isoDay(new Date(now)), moment.day);
  if (!moment.timed) return days > 0 ? { big: many(days, "day"), past: false } : { big: days === 0 ? "Today" : `${many(-days, "day")} ago`, past: true };
  const minutes = Math.ceil((moment.at - now) / 60_000);
  if (minutes >= 1440) return { big: many(days, "day"), past: false };
  if (minutes > 0) return { big: shortly(minutes), past: false };
  if (minutes === 0) return { big: "Now", past: true };
  return { big: `${-minutes >= 1440 ? many(-days, "day") : shortly(-minutes)} ago`, past: true };
}

function shortly(minutes: number): string {
  const h = Math.floor(minutes / 60);
  return [h && `${h} h`, (minutes % 60 || !h) && `${minutes % 60} min`].filter(Boolean).join(" ");
}

/** `25:00`, `1:30:00`. */
export function clockOf(seconds: number): string {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** The same for a screen reader: whole minutes until the last one. */
export function spoken(seconds: number): string {
  if (seconds < 60) return many(seconds, "second");
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? many(minutes, "minute") : [many(Math.floor(minutes / 60), "hour"), minutes % 60 && many(minutes % 60, "minute")].filter(Boolean).join(" ");
}
