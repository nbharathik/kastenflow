// What can be done to a project from the page of all projects without opening
// it. Each is one change with one Undo, through the actions the project's own
// pages use.

import { dayOf } from "../../../../lib/dates";
import type { NoteMeta } from "../../../../lib/vault/types";
import { addTodo } from "../../../dashboard/todo-actions";
import { setCell } from "../../../tags/save-value";
import { setPropertyChanges } from "../../../tags/views/table/bulk-changes";
import { runAndTell } from "../../../tags/views/table/bulk-run";
import { useWorkspace } from "../../../workspace/store";
import { setDay, tick } from "../../tasks/actions";
import type { TaskItem, TaskKeys } from "../../tasks/model";
import type { ProjectItem } from "./item";

/** The page a new to-do of the project goes to. */
const pageOf = (folder: string) => `projects/${folder}/_project.md`;

/** Ticks a step off. One from the first frame, before the vault was read, does nothing yet. */
export async function tickStep(step: TaskItem, keys: TaskKeys): Promise<void> {
  if (step.line || step.note) await tick([step], keys);
}

/** Moves a step to another day. */
export const moveStep = (step: TaskItem, day: string | null, said: string, keys: TaskKeys): Promise<void> => setDay([step], day, said, keys);

/** Adds what was typed as a to-do on the project's page; "on Friday" and the like give it a day. False when nothing was added. */
export const addStep = (folder: string, words: string): Promise<boolean> => (words.trim() ? addTodo(pageOf(folder), words) : Promise.resolve(false));

/** Gives the project a deadline, or takes it away. The property that holds it stays the same one. */
export const setDeadline = (item: Pick<ProjectItem, "s" | "dueKey">, day: string | null): Promise<boolean> => setCell(item.s.path, item.dueKey, day);

/** The property that holds a project's deadline: its `end` where only that is there. */
export const dueKeyOf = (props: Readonly<Record<string, unknown>>): "due" | "end" => (dayOf(props.due) === null && dayOf(props.end) !== null ? "end" : "due");

/** The same for the projects of these pages: several are one change with one notice. `said` is the day in words. */
export async function setDeadlines(pages: readonly NoteMeta[], day: string | null, said: string): Promise<void> {
  if (pages.length === 1) return void (await setCell(pages[0]!.path, dueKeyOf(pages[0]!.props), day));
  const changes = (["due", "end"] as const).flatMap((key) => setPropertyChanges(pages.filter((p) => dueKeyOf(p.props) === key), key, day).changes);
  if (changes.length === 0) return;
  const what = day === null ? `Took the deadline off ${pages.length} projects` : `${pages.length} projects are due ${said}`;
  await runAndTell(changes, what, pages.map((p) => p.path), what, "Put the deadlines back");
}

/** A new page in the project, to be written at once. It is a file from its first word on. */
export const addPage = (folder: string): void => useWorkspace.getState().newPage({ project: folder });
