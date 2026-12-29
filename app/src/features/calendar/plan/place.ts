// Putting a to-do on a day and an hour, or taking its day away: its own line
// says so, as one change with one Undo. It shows at once and is written after.

import { dayFrom, soonDay } from "../../../lib/dates";
import { withoutDay } from "../../../lib/repeat";
import type { TaskRow } from "../../../lib/vault/types";
import { dayTasks } from "../../dashboard/task-changes";
import { useTaskRows } from "../../dashboard/task-rows";
import { writeDay } from "../../dashboard/todo-actions";
import { useWorkspace } from "../../workspace/store";
import type { Dragged } from "../actions";

/** `at`: its new hour (`14:00`), null for none; left out, it keeps the one it has. False when nothing was changed. */
export async function placeTask(row: TaskRow, day: string | null, at?: string | null): Promise<boolean> {
  const hour = day === null ? null : at === undefined ? (row.at ?? null) : at;
  if (day === row.due && hour === (row.at ?? null)) return false;
  const written = useTaskRows.getState().expectAll([row], day, false, day === null ? undefined : at);
  try {
    const put = await writeDay(row, day, at);
    if (!put) return false;
    const name = withoutDay(row.text);
    const words = day === null ? `Took the day off “${name}”` : `Moved “${name}” to ${soonDay(day, dayFrom()).replace(/^(?:Today|Tomorrow|Yesterday)$/, (word) => word.toLowerCase())}${hour ? ` at ${hour}` : ""}`;
    useWorkspace.getState().toast(words, { label: "Undo", run: put.back, again: put.again });
    return true;
  } finally {
    written();
    // Refused, or read before it was written: the list says what the vault has.
    void useTaskRows.getState().load();
  }
}

/** The same for what the calendar drags: a to-do, or a page that is a task, whose day is a property (and has no hour). */
export function placeDragged(dragged: Extract<Dragged, { kind: "task" | "page" | "item" }>, day: string | null, at?: string | null): void {
  if (dragged.kind === "task") void placeTask(dragged.task, day, at);
  else void dayTasks({ todos: [], pages: [dragged.kind === "page" ? dragged.note : dragged.item.note] }, day);
}
