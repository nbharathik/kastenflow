// Where a new to-do goes, by the group it is typed in: its page, its
// project, its day, or the status of a task that is a page of its own.

import { todoMarkdown, type TodoLine } from "../../lib/todo-line";
import { addTodo } from "../dashboard/todo-actions";
import { addNote } from "../tags/actions";
import { useWorkspace } from "../workspace/store";
import { statusOf, TASK_TAG } from "./entries";
import { LATE, type TaskGroup } from "./filters";

export interface AddTo {
  /** The page it is written in. */
  path?: string;
  /** The project whose page it is written in. */
  project?: string;
  /** The day it gets, unless the line names one. */
  day?: string;
  /** Makes a page of its own, with this status ("" for none). */
  status?: string;
}

/** The target of a group, or null for one that nothing new belongs in. `where` is the place the list is narrowed to. */
export function addToOf(group: Pick<TaskGroup, "key" | "path" | "project" | "day" | "status">, where: string, options: readonly string[]): AddTo | null {
  if (group.key === LATE || group.status === "done" || group.status === "dropped") return null;
  const project = group.project ?? (where.startsWith("project:") ? where.slice("project:".length) : undefined);
  if (group.path) return { path: group.path };
  if (group.key === "~pages") return { project, status: "" };
  // A to-do in a page is open or done: the statuses between belong to tasks that are pages.
  if (group.status && group.status !== "todo") return { project, status: options.find((option) => statusOf(option) === group.status) ?? "" };
  return { project, day: group.day };
}

/** Writes what was typed where it belongs. False when it was refused, which is said. */
export async function addTask(line: TodoLine, to: AddTo): Promise<boolean> {
  const day = line.day ?? to.day ?? null;
  if (to.status !== undefined) {
    const due = day && line.time ? `${day} ${line.time}` : day;
    return (await addNote(TASK_TAG, line.text, { status: to.status, due }, { project: to.project ?? null })) !== null;
  }
  const path = to.path ?? (to.project ? `projects/${to.project}/_project.md` : await useWorkspace.getState().ensureJournal());
  return path !== null && addTodo(path, todoMarkdown({ ...line, day }));
}
