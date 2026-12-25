// The to-do actions for several lines at once: one notice and one Undo for
// all of them. Loaded with the list that lets you pick several.

import type { TaskRow } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { insist, undoMany } from "../workspace/undo-many";
import { flip, setTaskDay, tickTask, writeDay } from "./todo-actions";

/** Ticks several to-dos, or unticks them, with one notice and one Undo for all. Each is in the state its row says. */
export async function tickTasks(rows: readonly TaskRow[]): Promise<void> {
  if (rows.length < 2) return void (rows[0] && (await tickTask(rows[0])));
  const told = await Promise.all(rows.map((row) => flip(row, undefined, true)));
  const done = told.flatMap((t) => (t ? [t.now] : []));
  if (done.length === 0) return;
  const many = `${done.length} ${done.length === 1 ? "to-do" : "to-dos"}`;
  const ticked = done.every((row) => row.done) ? "Ticked" : done.some((row) => row.done) ? "Changed" : "Unticked";
  useWorkspace.getState().toast(`${ticked} ${many}`, { label: "Undo", run: undoMany(done, { name: (row) => row.text, back: (row) => insist((say) => flip(row, say)), did: "were put back", gone: "was changed since" }) });
}

/** The same for several to-dos, with one notice and one Undo for all. `said` is the day in words. */
export async function setTaskDays(rows: readonly TaskRow[], day: string | null, said: string): Promise<void> {
  if (rows.length < 2) return void (rows[0] && (await setTaskDay(rows[0], day)));
  const put = (await Promise.all(rows.map(async (row) => ({ row, way: await writeDay(row, day) })))).flatMap(({ row, way }) => (way ? [{ row, back: way.back }] : []));
  if (put.length === 0) return;
  const many = `${put.length} ${put.length === 1 ? "to-do" : "to-dos"}`;
  useWorkspace.getState().toast(`Set ${many} to ${said}`, { label: "Undo", run: undoMany(put, { name: (p) => p.row.text, back: (p) => insist(p.back), did: "got the old day back", gone: "was changed since" }) });
}
