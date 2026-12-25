// Lists of notes that stay the same object while they hold the same notes.
// Every save in the vault makes a new list of all notes; a database whose own
// pages did not change then has nothing to filter, sort or draw again.

import { useMemo, useRef } from "react";

import type { NoteMeta } from "../../lib/vault/types";

export const sameNotes = (a: readonly NoteMeta[], b: readonly NoteMeta[]): boolean => a === b || (a.length === b.length && a.every((note, i) => note === b[i]));

/** `notes`, or the list given before it while both hold the same notes in the same order. */
export function useSteady(notes: NoteMeta[]): NoteMeta[] {
  const before = useRef(notes);
  return useMemo(() => (before.current = sameNotes(before.current, notes) ? before.current : notes), [notes]);
}
