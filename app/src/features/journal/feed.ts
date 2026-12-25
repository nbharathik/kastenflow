// What the journal lists beside the day's page: today, yesterday and the
// days with something in them, and a mark on each calendar day that
// has something: its page, notes made or edited, or things due.

import { addDays, isDay } from "../../lib/dates";
import type { NoteMeta } from "../../lib/vault/types";
import type { DateItem } from "../calendar/dates";
import { activityByDay } from "../calendar/dates";
import { eachDay, type DateRange } from "../calendar/ranges";
import { journalDays } from "../workspace/tree";

export interface DayMark {
  /** The day has a journal page. */
  journal: boolean;
  /** Notes made or edited that day. */
  activity: number;
  /** Things due that day. */
  due: number;
  /** Ranges under way that day, such as a trip. */
  ongoing: number;
}

/** A mark for each day with anything on it, for the mini calendar. */
export function dayMarks(notes: readonly NoteMeta[], items: readonly DateItem[], ranges: readonly DateRange[] = []): Map<string, DayMark> {
  const marks = new Map<string, DayMark>();
  const at = (day: string) => {
    let mark = marks.get(day);
    if (!mark) marks.set(day, (mark = { journal: false, activity: 0, due: 0, ongoing: 0 }));
    return mark;
  };
  for (const day of pagesByDay(notes).keys()) at(day).journal = true;
  for (const [day, found] of activityByDay(notes)) at(day).activity += found.created.length + found.edited.length;
  for (const item of items) at(item.day).due += 1;
  for (const range of ranges) for (const day of eachDay(range)) at(day).ongoing += 1;
  return marks;
}

/** "Today", "Yesterday", "Tomorrow" or null for other days. */
export function relativeDay(day: string, today: string, yesterday: string, tomorrow: string): string | null {
  if (day === today) return "Today";
  if (day === yesterday) return "Yesterday";
  if (day === tomorrow) return "Tomorrow";
  return null;
}

/** The journal page's path for a day, whether or not it exists yet. */
export function journalPath(day: string): string {
  return `journal/${day.slice(0, 4)}/${day}.md`;
}

/** The day a journal place shows: its page's day, or today. */
export function dayOfPath(path: string | undefined, today: string): string {
  const day = path?.match(/(\d{4}-\d{2}-\d{2})\.md$/)?.[1];
  return day ?? today;
}

/** The day a journal note is for: its file's name, or a title that is a
 * day. A folder opened as it is may name its days otherwise. */
export function dayOfNote(note: NoteMeta): string | null {
  const named = /(\d{4}-\d{2}-\d{2})\.md$/.exec(note.path)?.[1];
  return named ?? (isDay(note.title) ? note.title : null);
}

/** Whether the page of a day has anything in it. Only one that is known to be empty does not: it has no words, and was never changed
 * since it was made (as a day was looked at, by an earlier version). One without words that was changed has a picture or a drawing. */
export function written(note: NoteMeta): boolean {
  return note.excerpt.trim() !== "" || note.words > 0 || note.created === null || note.created !== note.updated;
}

/** The vault's journal pages by the day they are for. */
export function pagesByDay(notes: readonly NoteMeta[]): Map<string, NoteMeta> {
  const pages = new Map<string, NoteMeta>();
  for (const note of journalDays(notes)) {
    const day = dayOfNote(note);
    if (day && (!pages.has(day) || note.path === journalPath(day))) pages.set(day, note);
  }
  return pages;
}

/** The days the journal lists beside the page, newest first: today and
 * yesterday, the day shown, and every earlier day with something in it. */
export function daysBack(notes: readonly NoteMeta[], today: string, shown: string = today): string[] {
  const days = new Set([today, addDays(today, -1)]);
  if (shown <= today) days.add(shown);
  for (const n of journalDays(notes)) {
    const day = dayOfNote(n);
    if (day && day < today && written(n)) days.add(day);
  }
  return [...days].sort().reverse();
}
