// When the Inbox's notes were caught, and the days its list groups them by.
// Keeping one is `keep-thought.ts`.

import type { NoteFile, NoteMeta } from "../../lib/vault/types";
import { dateOf, dayOf, isoDay, momentOf } from "../../lib/dates";
import { useWorkspace } from "./store";
import type { UndoNotice } from "./notices";
import { untouched, type Say } from "./undo";

/** Undo for a note that was just caught: it goes to the trash, while nothing was written in it since. */
export function undoCapture(card: NoteFile): UndoNotice {
  return { label: "Undo", run: (say: Say) => useWorkspace.getState().trash(card.meta.path, false, say), fits: () => untouched(card) };
}

/** When a card was caught: its `created` stamp, else its file's time. */
export function caughtAt(note: Pick<NoteMeta, "created" | "modified">): number {
  return momentOf(note.created) ?? note.modified;
}

/** The day a card was caught on. */
export const caughtDay = (note: Pick<NoteMeta, "created" | "modified">): string => dayOf(note.created) ?? isoDay(new Date(note.modified));

/** Cards by the day they were caught, newest day first: "Today",
 * "Yesterday", a weekday within the week, then the date. */
export function byDay<T extends Pick<NoteMeta, "created" | "modified">>(cards: readonly T[], now = new Date()): { label: string; cards: T[] }[] {
  const today = isoDay(now);
  const yesterday = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const weekAgo = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
  const groups = new Map<string, T[]>();
  for (const card of [...cards].sort((a, b) => caughtAt(b) - caughtAt(a))) {
    const day = caughtDay(card);
    groups.set(day, [...(groups.get(day) ?? []), card]);
  }
  return [...groups].map(([day, list]) => {
    const date = dateOf(day);
    const label =
      day === today
        ? "Today"
        : day === yesterday
          ? "Yesterday"
          : day >= weekAgo
            ? date.toLocaleDateString(undefined, { weekday: "long" })
            : date.toLocaleDateString(undefined, { day: "numeric", month: "long", ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }) });
    return { label, cards: list };
  });
}
