// The timers started in widgets. They belong to the window, not to the page:
// one goes on while its page is closed, and is kept on this computer, so that
// starting the app again finds it. Nothing about them is written in the note.
// What is kept is when a timer ends, so a sleep or a hidden window costs it
// nothing.

import { useCallback, useSyncExternalStore } from "react";

import { onWake } from "../../../lib/wake";
import { useWorkspace } from "../../workspace/store";

/** Running until `end`, stopped with `left` to go, or over since `over`; all in milliseconds. */
export type Timer = { end: number; words: string } | { left: number; at: number } | { over: number };

const KEY = "kasten.widgets.timers";
/** A timer nobody came back to is forgotten after this long. */
const KEPT_MS = 7 * 86_400_000;
/** The longest wait set at once; browsers cannot count much further than three weeks. */
const LONGEST = 3_600_000;

const isTimer = (value: unknown): value is Timer => {
  if (typeof value !== "object" || value === null) return false;
  const t = value as Record<string, unknown>;
  return Number.isFinite(t.end) || Number.isFinite(t.over) || (Number.isFinite(t.left) && Number.isFinite(t.at));
};

let timers: Record<string, Timer> | null = null;
let alarm: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function load(): Record<string, Timer> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (typeof saved !== "object" || saved === null) return {};
    return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, Timer] => isTimer(entry[1])));
  } catch {
    // Storage that is switched off or unreadable: timers last as long as the window.
    return timers ?? {};
  }
}

const ageOf = (timer: Timer): number => ("end" in timer ? timer.end : "over" in timer ? timer.over : timer.at);

function keep(next: Record<string, Timer>): void {
  timers = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // As in `load`: it still runs in this window.
  }
}

function tell(): void {
  for (const run of [...listeners]) run();
}

/** Ends the timers whose time has come, and waits for the next. `quiet`: they ended while the app was closed. */
function settle(quiet = false): void {
  if (alarm !== null) clearTimeout(alarm);
  alarm = null;
  const now = Date.now();
  // Another window may have ended one already, and said so.
  const all = load();
  const ended = Object.entries(all).filter((entry): entry is [string, { end: number; words: string }] => "end" in entry[1] && entry[1].end <= now);
  if (ended.length > 0) {
    keep({ ...all, ...Object.fromEntries(ended.map(([key, { end }]) => [key, { over: end }])) });
    if (!quiet) for (const [, { words }] of ended) useWorkspace.getState().toast(words);
  } else timers = all;
  const next = Math.min(...Object.values(timers ?? {}).flatMap((t) => ("end" in t ? [t.end] : [])));
  if (Number.isFinite(next)) alarm = setTimeout(() => settle(), Math.min(LONGEST, Math.max(0, next - now)));
  tell();
}

/** Reads what was kept, once, and follows it from then on. */
function all(): Record<string, Timer> {
  if (timers) return timers;
  const now = Date.now();
  keep(Object.fromEntries(Object.entries(load()).filter(([, timer]) => now - ageOf(timer) < KEPT_MS)));
  settle(true);
  // Another window started, stopped or ended one.
  window.addEventListener("storage", (event) => {
    if (event.key === KEY) settle();
  });
  onWake(() => settle());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden") settle();
  });
  return timers!;
}

function put(key: string, timer: Timer | null): void {
  all();
  const { [key]: _, ...rest } = load();
  keep(timer ? { ...rest, [key]: timer } : rest);
  settle();
}

/** The name a timer is kept by: its page, its title and its length. */
export const timerKey = (page: string | null, title: string, seconds: number): string => JSON.stringify([page ?? "", title, seconds]);

/** Starts a timer, or lets a stopped one go on, with `ms` to go; `words` are said when it is over. */
export const startTimer = (key: string, ms: number, words: string): void => put(key, { end: Date.now() + ms, words });
export const pauseTimer = (key: string): void => {
  const timer = all()[key];
  if (timer && "end" in timer) put(key, { left: Math.max(0, timer.end - Date.now()), at: Date.now() });
};
export const clearTimer = (key: string): void => put(key, null);

function listen(run: () => void): () => void {
  listeners.add(run);
  return () => void listeners.delete(run);
}

/** The timer kept by this name, if it was started. */
export function useTimer(key: string | null): Timer | undefined {
  return useSyncExternalStore(
    listen,
    useCallback(() => (key === null ? undefined : all()[key]), [key]),
  );
}

/** Forgets what the window holds, as closing it does; what is kept on the computer stays. For tests. */
export function closeTimers(): void {
  if (alarm !== null) clearTimeout(alarm);
  alarm = null;
  timers = null;
}
