// What the Tasks tab does to its rows. Task pages change together, as one
// change with one Undo; a to-do line is a change to the page it stands on.

import { withDay } from "../../../lib/repeat";
import { say as speak } from "../../../lib/say";
import type { Status } from "../../../ui/StatusMark";
import { addTodo } from "../../dashboard/todo-actions";
import { setTaskDays, tickTasks } from "../../dashboard/todo-many";
import { trashAll } from "../../library/bulk";
import { setCell } from "../../tags/save-value";
import { moveChanges, setPropertyChanges, tagChanges, tooMany, type Planned } from "../../tags/views/table/bulk-changes";
import { announce, bulkDeps } from "../../tags/views/table/bulk-extra";
import { runAndTell } from "../../tags/views/table/bulk-run";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { remember } from "../../workspace/undo";
import { TASK_TAG, type NewIn, type TaskItem, type TaskKeys } from "./model";

const toast: ReturnType<typeof useWorkspace.getState>["toast"] = (...said) => useWorkspace.getState().toast(...said);
const notesOf = (items: readonly TaskItem[]) => items.flatMap((i) => (i.note ? [i.note] : []));
const linesOf = (items: readonly TaskItem[]) => items.flatMap((i) => (i.line ? [i.line] : []));
const counted = (n: number) => `${n.toLocaleString()} ${n === 1 ? "task" : "tasks"}`;

async function batch(planned: Planned, paths: readonly string[], reason: string, done: string, undone: string): Promise<boolean> {
  const big = tooMany(planned.changes.length);
  if (big) {
    toast(big);
    return false;
  }
  return planned.changes.length === 0 || runAndTell(planned.changes, reason, paths, done, undone);
}

/** Sets one property on the task pages: one by one page it is shown at once and Ctrl+Z takes it back; several are one change. */
async function setAll(items: readonly TaskItem[], key: string, value: string | null, said: string): Promise<void> {
  const notes = notesOf(items);
  if (notes.length === 1) return void (await setCell(notes[0]!.path, key, value));
  const what = `Set ${key} to ${said} on ${counted(notes.length)}`;
  if (notes.length > 1) await batch(setPropertyChanges(notes, key, value), notes.map((n) => n.path), what, what, `Took back the change to ${key}`);
}

/** Gives the rows a status. A to-do line is open or done and nothing between. */
export async function setStatus(items: readonly TaskItem[], status: Status, keys: TaskKeys): Promise<void> {
  const word = keys.words[status];
  const pages = items.filter((i) => i.note && i.status !== status);
  const lines = linesOf(items);
  const work: Promise<unknown>[] = [];
  if (pages.length > 0 && word) work.push(setAll(pages, keys.status, word, word));
  if (status === "done" || status === "todo") work.push(tickTasks(lines.filter((line) => line.done !== (status === "done"))));
  else if (lines.length > 0) toast(`${lines.length === 1 ? "A to-do on a page is" : "To-dos on a page are"} open or done. Make a task page for more.`);
  await Promise.all(work);
}

/** Ticks the rows, or unticks them when all of them are done. */
export const tick = (items: readonly TaskItem[], keys: TaskKeys): Promise<void> => setStatus(items, items.every((i) => i.status === "done") ? "todo" : "done", keys);

export async function setDay(items: readonly TaskItem[], day: string | null, said: string, keys: TaskKeys): Promise<void> {
  await Promise.all([setAll(items.filter((i) => i.note), keys.due, day, said), setTaskDays(linesOf(items), day, said)]);
}

/** Moves the task pages to another project. A to-do line stays on its page. */
export async function moveTasks(items: readonly TaskItem[], project: string, where: string): Promise<boolean> {
  const { notes: all } = useWorkspace.getState();
  const notes = notesOf(items);
  const what = `${counted(notes.length)} to ${where}`;
  return batch(moveChanges(notes, all, project), notes.map((n) => n.path), `Move ${what}`, `Moved ${what}`, "Moved them back");
}

export async function tagTasks(items: readonly TaskItem[], tag: string): Promise<void> {
  const notes = notesOf(items);
  await batch(tagChanges(notes, tag), notes.map((n) => n.path), `Add #${tag} to ${counted(notes.length)}`, `Tagged ${counted(notes.length)} #${tag}`, `Took back the tag #${tag}`);
}

export async function trashTasks(items: readonly TaskItem[]): Promise<void> {
  const deps = bulkDeps();
  if (!deps) return;
  try {
    announce(await trashAll(deps, notesOf(items).map((n) => n.path)), toast);
  } catch (err) {
    toast(err instanceof Error ? err.message : String(err), "failed");
  }
}

/** Makes what was typed at the foot of a group. False when it could not be. */
export async function addTask(title: string, into: NewIn, folder: string, keys: TaskKeys): Promise<boolean> {
  const words = title.trim();
  if (!words) return false;
  if (into.as === "line") {
    const added = await addTodo(into.page, into.day ? (withDay(words, into.day) ?? words) : words);
    if (added) speak(`Added ${words}`);
    return added;
  }
  const word = keys.words[into.status];
  const made = await useWorkspace.getState().create({ kind: "page", title: words, tags: [TASK_TAG], props: word ? { [keys.status]: word } : {}, project: folder }, false);
  if (!made) return false;
  remember(`Made “${titleOf(made.meta)}”`, { run: (say) => useWorkspace.getState().trash(made.meta.path, true, say) });
  speak(`Added ${words}`);
  return true;
}
