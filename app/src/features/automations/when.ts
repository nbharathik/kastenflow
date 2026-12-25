// When an automation starts: the choices, their words and the next time.
// The core keeps the real schedule; this is what the editor shows before
// anything is saved. Pure.

import { daysInMonth } from "../../lib/dates";
import type { When, Weekday } from "./types";

export const WEEKDAYS: readonly { id: Weekday; label: string; short: string }[] = [
  { id: "monday", label: "Monday", short: "Mon" },
  { id: "tuesday", label: "Tuesday", short: "Tue" },
  { id: "wednesday", label: "Wednesday", short: "Wed" },
  { id: "thursday", label: "Thursday", short: "Thu" },
  { id: "friday", label: "Friday", short: "Fri" },
  { id: "saturday", label: "Saturday", short: "Sat" },
  { id: "sunday", label: "Sunday", short: "Sun" },
];

export type WhenChoice = "day" | "week" | "month" | "button" | "capture" | "tag";

export const WHEN_CHOICES: readonly { id: WhenChoice; label: string }[] = [
  { id: "day", label: "Every day" },
  { id: "week", label: "On days of the week" },
  { id: "month", label: "Every month" },
  { id: "tag", label: "When a note gets a tag" },
  { id: "capture", label: "When something is captured" },
  { id: "button", label: "Only when I press Run" },
];

export const choiceOf = (when: When): WhenChoice => (when.kind === "time" ? when.every : when.kind);

/** `when` with another start; the time of day stays from one schedule to the next. */
export function withChoice(when: When, choice: WhenChoice): When {
  if (choice === "tag") return { kind: "tag", tag: when.kind === "tag" ? when.tag : "" };
  if (choice === "capture" || choice === "button") return { kind: choice };
  const at = when.kind === "time" ? when.at : "09:00";
  if (choice === "week") return { kind: "time", every: "week", at, days: when.kind === "time" && when.days?.length ? when.days : ["monday"] };
  if (choice === "month") return { kind: "time", every: "month", at, day: (when.kind === "time" && when.day) || 1 };
  return { kind: "time", every: "day", at };
}

/** Whether a note starts it, for the steps that need one. */
export const hasNote = (when: When): boolean => when.kind === "tag" || when.kind === "capture";

export const isTime = (at: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(at);

/** The next time after `now`, or null when no clock starts it. */
export function nextTime(when: When, now: Date = new Date()): Date | null {
  if (when.kind !== "time" || !isTime(when.at)) return null;
  const [hour, minute] = when.at.split(":").map(Number) as [number, number];
  const days = when.days ?? [];
  // A month and a day ahead holds every schedule there is.
  for (let ahead = 0; ahead <= 62; ahead++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead, hour, minute);
    if (at <= now) continue;
    if (when.every === "week" && !days.includes(WEEKDAYS[(at.getDay() + 6) % 7]!.id)) continue;
    // A shorter month's last day counts.
    if (when.every === "month" && at.getDate() !== Math.min(when.day ?? 1, daysInMonth(at.getFullYear(), at.getMonth() + 1))) continue;
    return at;
  }
  return null;
}

// As the sentence and the file write a time: "16:00".
const CLOCK = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const DAY = new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" });

/** A moment near now, with its time: "today, 16:00", "Fri 4 Dec, 16:00". */
export function momentWords(millis: number, now: Date = new Date()): string {
  const at = new Date(millis);
  const away = Math.round((new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
  const day = away === 0 ? "today" : away === 1 ? "tomorrow" : away === -1 ? "yesterday" : DAY.format(at);
  return `${day}, ${CLOCK.format(at)}`;
}
