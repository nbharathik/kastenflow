// What finishes an item shows its end at once: the item leaves the list as the
// key is pressed, and the change to the file follows. The changes run one after
// another, so that quick keys never meet in the vault, and an item on its way
// out is not asked twice. Where one fails, its item is in the list again.

import { create } from "zustand";

import type { NoteMeta } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { undoLast, undoNewest } from "../workspace/undo";

interface Going {
  /** The items on their way, by path and by id: a change of two steps shows no half of it. */
  keys: ReadonlySet<string>;
  /** The item an Undo has just put back, for the view to show; a new object each time. */
  back: { path: string } | null;
}

export const useGoing = create<Going>()(() => ({ keys: new Set(), back: null }));

/** Whether an item is on its way out. */
export const isGoing = (keys: ReadonlySet<string>, note: Pick<NoteMeta, "path" | "id">): boolean => keys.has(note.path) || (Boolean(note.id) && keys.has(note.id!));

/** Keeps these notes out of the list while `run` works on them. */
export async function hidden<T>(notes: readonly Pick<NoteMeta, "path" | "id">[], run: () => Promise<T>): Promise<T> {
  const keys = notes.flatMap((n) => (n.id ? [n.path, n.id] : [n.path]));
  useGoing.setState((s) => ({ keys: new Set([...s.keys, ...keys]) }));
  try {
    return await run();
  } finally {
    useGoing.setState((s) => ({ keys: new Set([...s.keys].filter((key) => !keys.includes(key))) }));
  }
}

/** Has the view show an item that is back. */
export const showAgain = (path: string): void => useGoing.setState({ back: { path } });

let line: Promise<unknown> = Promise.resolve();
let waiting = 0;

/** Finishes the items at `paths`: they leave the list now, and `run` follows when what came before it is done. Those already on their way are left out. */
export function finish(paths: readonly string[], run: (paths: string[]) => Promise<unknown>): Promise<void> {
  const { notes, toast } = useWorkspace.getState();
  const { keys } = useGoing.getState();
  const going = paths.map((path) => noteAt(notes, path)).filter((n): n is NoteMeta => n !== undefined && !isGoing(keys, n));
  if (going.length === 0) return Promise.resolve();
  waiting++;
  const before = line;
  const mine = hidden(going, () => before.then(() => run(going.map((n) => n.path))))
    .catch((err: unknown) => toast(err instanceof Error ? err.message : String(err), "failed"))
    .finally(() => waiting--);
  line = mine;
  return mine.then(() => {});
}

/** Whether a change still runs. */
export const isSaving = (): boolean => waiting > 0;

/** Undoes the last thing done, once it is done: right after a key its change may still be running. */
export const undoAfter = (): Promise<void> => line.then(undoLast);

/** The same for Ctrl+Z, which also takes back what was written in a page. */
export const undoNewestAfter = (): Promise<void> => line.then(undoNewest);
