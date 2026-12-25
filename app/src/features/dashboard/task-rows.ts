// Every to-do in the vault, from the core's index, shared by the dashboards:
// a project page that reloads or a second dashboard shows the list at once
// instead of fetching it again. Read again, once, whenever notes change.

import { useEffect } from "react";
import { create } from "zustand";

import { withDay, withDayAndTime, withoutDay } from "../../lib/repeat";
import type { NoteMeta, TaskRow } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";

/** A to-do in the lists. One that was ticked a moment ago keeps the place it had: `filed` is whether it was done then. */
export type ListedTask = TaskRow & { filed?: boolean };

/** Whether a list shows the to-do among the done ones. */
export const listedDone = (row: ListedTask): boolean => row.filed ?? row.done;

interface TaskRowsState {
  /** Null until read. */
  rows: ListedTask[] | null;
  load(): Promise<void>;
  /** Shows a tick before the vault has it, also in a list read meanwhile; the answer is called when it is written or
   * refused. With `still` the lists stand still for a moment, so that the next click meets the to-do it was meant for:
   * the ticked one stays where it is, and what else changed is read once the ticking pauses. */
  expect(row: TaskRow, still: boolean): () => void;
  /** The same for several at once, which all get the day `day` (null takes it off) and
   * the hour `at` where one is given, or without a day the other state of their box. */
  expectAll(rows: readonly TaskRow[], day: string | null | undefined, still: boolean, at?: string | null): () => void;
}

/** Where the to-do `meant` stands now among `tasks` of its page: on its line, or, when lines above it came or went, on
 * the only one that says the same. Null when it says something else by now, or nobody can tell which one it is. */
export function placeOf<T extends Pick<TaskRow, "line" | "done" | "text">>(tasks: readonly T[], meant: Pick<TaskRow, "line" | "done" | "text">): T | null {
  const same = tasks.filter((t) => t.done === meant.done && t.text === meant.text);
  return same.find((t) => t.line === meant.line) ?? (same.length === 1 ? same[0]! : null);
}

/** The rows a list shows, each named by its page and words, not by its line or day: a row that is in use (its day is
 * being typed) stays the same one while the page changes round it. */
export function rowKeys(rows: readonly ListedTask[] | null): ReadonlyMap<TaskRow, string> {
  const seen = new Map<string, number>();
  return new Map(
    (rows ?? []).map((row) => {
      const words = `${row.path}\n${row.due ? withoutDay(row.text) : row.text}`;
      const n = seen.get(words) ?? 0;
      seen.set(words, n + 1);
      return [row, `${words}\n${n}`];
    }),
  );
}

/** Loads cross: the newest one's answer wins. */
let latest = 0;
/** A to-do changed here and not written yet, as it was: ticked or unticked, or with `day` given that day. */
interface Expected {
  row: TaskRow;
  day?: string | null;
  at?: string | null;
}
/** All of them, in the order they were changed. */
let expected: readonly Expected[] = [];
/** How long the lists stand still after a tick. */
const STILL_MS = 900;
let still: ReturnType<typeof setTimeout> | null = null;

/** The row with another day and hour, or without one. */
function onDay(row: ListedTask, day: string | null, at?: string | null): ListedTask {
  if (day === null) return { ...row, text: withoutDay(row.text), due: null, at: null };
  if (at === undefined) return { ...row, text: withDay(row.text, day) ?? row.text, due: day };
  return { ...row, text: withDayAndTime(row.text, day, at) ?? row.text, due: day, at };
}

function asExpected(rows: ListedTask[], those: readonly Expected[], stays = false): ListedTask[] {
  return those.reduce((list, { row: was, day, at }) => {
    const now = placeOf(list.filter((r) => r.path === was.path), was);
    if (!now) return list;
    const next = day === undefined ? { ...now, done: !now.done, filed: stays ? listedDone(now) : undefined } : onDay(now, day, at);
    return list.map((r) => (r === now ? next : r));
  }, rows);
}

/** How many lists are open, and the order their pages have. The vault names the page changed last first; while a list
 * is open each page keeps its place all the same, or ticking in one would throw it to the top under the pointer. */
let openLists = 0;
let pages: string[] = [];

function inPlace(rows: TaskRow[]): TaskRow[] {
  if (!openLists) return rows;
  const place = new Map(pages.map((path, i) => [path, i]));
  // A page that is new to the list comes first.
  const held = [...rows].sort((a, b) => (place.get(a.path) ?? -1) - (place.get(b.path) ?? -1));
  pages = [...new Set(held.map((r) => r.path))];
  return held;
}

export const useTaskRows = create<TaskRowsState>()((set, get) => ({
  rows: null,
  async load() {
    const client = useWorkspace.getState().client;
    // While the lists stand still they are read when that is over.
    if (!client || still) return;
    const mine = ++latest;
    try {
      const rows = await client.tasks();
      if (mine === latest) set({ rows: asExpected(inPlace(rows), expected) });
    } catch {
      // Keep what we had.
    }
  },
  expect: (row, stays) => get().expectAll([row], undefined, stays),
  expectAll(rows, day, stays, at) {
    const mine: Expected[] = rows.map((row) => ({ row, day, at }));
    expected = [...expected, ...mine];
    set((s) => ({ rows: s.rows && asExpected(s.rows, mine, stays) }));
    if (stays) {
      // A read on its way says how things were before.
      latest++;
      if (still) clearTimeout(still);
      still = setTimeout(() => {
        still = null;
        void get().load();
      }, STILL_MS);
    }
    return () => {
      expected = expected.filter((one) => !mine.includes(one));
    };
  },
}));

// Another vault never shows the first one's to-dos (and a read of the first still on its way is dropped).
useWorkspace.subscribe((state, before) => {
  if (!before.client || state.client === before.client) return;
  latest++;
  if (still) clearTimeout(still);
  still = null;
  expected = [];
  useTaskRows.setState({ rows: null });
});

let askedFor: readonly NoteMeta[] | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
/** How many windows' lists read this one now: the read waits for them, and stops when the last has gone. */
let readers = 0;

/** The vault's to-dos, read again a moment after the notes change. Any number of
 * dashboards share one read; the wait ends with the last of them, and another
 * vault never shows the first one's to-dos. With `wanted` false nothing is read
 * or watched: for a block that asks for pages, or is scrolled far away. */
export function useTaskList(wanted = true): ListedTask[] | null {
  const notes = useWorkspace((s) => (wanted ? s.notes : null));
  useEffect(() => {
    if (!wanted) return;
    openLists++;
    return () => {
      if (--openLists === 0) pages = [];
    };
  }, [wanted]);
  useEffect(() => {
    if (!notes) return;
    readers++;
    if (notes !== askedFor) {
      askedFor = notes;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        void useTaskRows.getState().load();
      }, 120);
    }
    return () => {
      if (--readers > 0) return;
      // The last one left before the read: no read for nobody, and the next window to open asks again.
      if (timer) clearTimeout(timer);
      timer = null;
      askedFor = null;
    };
  }, [notes]);
  return useTaskRows((s) => (wanted ? s.rows : null));
}

/** Open to-dos first: overdue, then by day (undated last), then by page and line. */
export function byUrgency(a: ListedTask, b: ListedTask): number {
  if (listedDone(a) !== listedDone(b)) return listedDone(a) ? 1 : -1;
  if (a.due !== b.due) return a.due === null ? 1 : b.due === null ? -1 : a.due.localeCompare(b.due);
  return a.path.localeCompare(b.path) || a.line - b.line;
}
