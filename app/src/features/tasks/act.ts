// What can be done with picked tasks. To-dos and task pages change together,
// as one change with one Undo; moving, tagging and trashing are for pages, as
// a to-do lives in the page it is written in.

import { dayTasks, statusTasks, tickTasks, type TaskPick } from "../dashboard/task-changes";
import type { BulkDeps, Done } from "../library/bulk";
import { announce } from "../library/bulk";
import { useWorkspace } from "../workspace/store";
import { isOver, statusOf, type TaskEntry } from "./entries";

export const pickOf = (entries: readonly TaskEntry[]): TaskPick => ({
  todos: entries.flatMap((entry) => (entry.row ? [entry.row] : [])),
  pages: entries.flatMap((entry) => (entry.note ? [entry.note] : [])),
});

/** Ticks them all, or opens them again where every one is ticked. */
export function tick(entries: readonly TaskEntry[]): Promise<boolean> {
  const done = !entries.every((entry) => isOver(entry.status));
  return tickTasks(pickOf(entries.filter((entry) => isOver(entry.status) !== done)), done);
}

export const setDay = (entries: readonly TaskEntry[], day: string | null): Promise<boolean> => dayTasks(pickOf(entries.filter((entry) => entry.due !== day)), day);

export const setStatus = (entries: readonly TaskEntry[], status: string): Promise<boolean> => statusTasks(pickOf(entries), status, isOver(statusOf(status)));

/** The pages among them, for what only a page can do; says so when there are none. */
export function pagesAmong(entries: readonly TaskEntry[], what: string): string[] {
  const paths = entries.flatMap((entry) => (entry.note ? [entry.note.path] : []));
  if (paths.length === 0) useWorkspace.getState().toast(entries.length === 1 ? `This to-do lives in “${entries[0]!.page}”; only a task with a page of its own can be ${what}` : `To-dos live in their pages; only tasks with a page of their own can be ${what}`);
  return paths;
}

/** Runs one change of several pages, then says what it did, with its Undo. False when it failed. */
export async function runOnPages(action: (deps: BulkDeps) => Promise<Done>, says: (text: string | null) => void, verb: string): Promise<boolean> {
  const { client, noteChanged, refresh, move, trash, toast } = useWorkspace.getState();
  if (!client) return false;
  says(`${verb}…`);
  try {
    const done = await action({
      client,
      notes: () => useWorkspace.getState().notes,
      noteChanged,
      refresh,
      move: (path, project) => move(path, project, true),
      trash: (path) => trash(path, true),
      progress: (n, total) => total > 1 && says(`${verb} ${n} of ${total}…`),
      noun: "task",
    });
    announce(done, toast);
    return true;
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err), "failed");
    return false;
  } finally {
    says(null);
  }
}
