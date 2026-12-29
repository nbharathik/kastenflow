// What a person does in a review before it is saved: what they leave out of
// the note, their answers and the summary. It lasts while the window is open,
// for each vault, review and period, so going to a page and coming back loses
// nothing. Nothing of it is written anywhere until "Save as note".

import { useCallback } from "react";
import { create } from "zustand";

export interface Held {
  /** The ids of the rows left out of the note; everything else is kept. */
  out: readonly string[];
  /** The answers, by their question. */
  answers: Readonly<Record<string, string>>;
  /** The assistant's summary, as edited since; null until there is one. */
  summary: string | null;
  /** The first day a project's review looked back to. Marking it reviewed moves the project's last review to today, and what is on the screen must stay. */
  from: string | null;
}

export const NOTHING_HELD: Held = { out: [], answers: {}, summary: null, from: null };

export const useHeldReviews = create<{ of: Readonly<Record<string, Held>> }>()(() => ({ of: {} }));

/** `review` is the kind, or the project's place; `day` the last day of the period. */
export const heldKey = (vault: string, review: string, day: string): string => `${vault}\n${review}\n${day}`;

export const heldNow = (key: string): Held => useHeldReviews.getState().of[key] ?? NOTHING_HELD;

export function hold(key: string, patch: Partial<Held>): void {
  useHeldReviews.setState((s) => ({ of: { ...s.of, [key]: { ...(s.of[key] ?? NOTHING_HELD), ...patch } } }));
}

/** Keeps these rows in the note, or leaves them out. */
export function keepRows(key: string, ids: readonly string[], keep: boolean): void {
  const out = new Set(heldNow(key).out);
  for (const id of ids) {
    if (keep) out.delete(id);
    else out.add(id);
  }
  hold(key, { out: [...out] });
}

export function useHeld<T>(key: string, read: (held: Held) => T): T {
  return useHeldReviews(useCallback((s) => read(s.of[key] ?? NOTHING_HELD), [key, read]));
}
