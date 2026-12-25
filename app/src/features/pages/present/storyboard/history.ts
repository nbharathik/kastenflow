// Undo inside the storyboard: the states it was in, one step for each thing done. Typing in one field is one step until there is a pause or
// something else is done.

/** Typing that goes on within this time is still the same step. */
const PAUSE_MS = 1000;
const MOST = 200;

export interface History<T> {
  past: readonly T[];
  now: T;
  future: readonly T[];
  /** What was typed in last, and when, while more of the same would join it. */
  typing: { field: string; at: number } | null;
}

export const startOf = <T>(now: T): History<T> => ({ past: [], now, future: [], typing: null });

/** Goes on to `next`. With `field`, the step is typing in that field and joins the one before it while the person goes on. */
export function stepTo<T>(history: History<T>, next: T, field: string | null, at: number): History<T> {
  if (Object.is(next, history.now)) return history;
  const { typing } = history;
  const typed = field === null ? null : { field, at };
  if (typing && typed && typing.field === typed.field && at - typing.at < PAUSE_MS) return { ...history, now: next, future: [], typing: typed };
  return { past: [...history.past, history.now].slice(-MOST), now: next, future: [], typing: typed };
}

export function back<T>(history: History<T>): History<T> {
  const before = history.past.at(-1);
  if (before === undefined) return history;
  return { past: history.past.slice(0, -1), now: before, future: [history.now, ...history.future], typing: null };
}

export function forward<T>(history: History<T>): History<T> {
  const [after, ...future] = history.future;
  if (after === undefined) return history;
  return { past: [...history.past, history.now], now: after, future, typing: null };
}
