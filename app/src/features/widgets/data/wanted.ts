// A value that is changed faster than the note comes back: what the person
// chose shows at once and is what the next click counts from, until the note
// says the same. If the note never does (the change was refused, or something
// else changed it), the note wins after a moment.

import { useEffect, useReducer, useRef } from "react";

const PATIENCE_MS = 2500;

export interface Wanted<T> {
  value: T;
  /** The value as of this very moment, for a click that comes before the next drawing. */
  now(): T;
  set(value: T): void;
}

export function useWanted<T extends string | number>(source: T, send: (value: T) => void): Wanted<T> {
  const [version, redraw] = useReducer((n: number) => n + 1, 0);
  const kept = useRef<{ source: T; sent: T[] }>({ source, sent: [] });
  const latest = useRef(send);
  latest.current = send;
  const state = kept.current;
  if (state.source !== source) {
    state.source = source;
    const at = state.sent.indexOf(source);
    // An answer to one of the changes made here; anything else is news, and counts.
    state.sent = at < 0 ? [] : state.sent.slice(at + 1);
  }
  useEffect(() => {
    if (kept.current.sent.length === 0) return;
    const timer = setTimeout(() => {
      kept.current.sent = [];
      redraw();
    }, PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [version]);

  const now = () => kept.current.sent.at(-1) ?? kept.current.source;
  return {
    value: now(),
    now,
    set(value) {
      if (value === now()) return;
      kept.current.sent.push(value);
      redraw();
      latest.current(value);
    },
  };
}
