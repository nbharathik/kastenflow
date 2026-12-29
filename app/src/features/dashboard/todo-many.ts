// The to-do actions for several lines at once: one notice and one Undo for
// all of them. Loaded with the list that lets you pick several.

import type { TaskRow } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import type { UndoAction } from "../workspace/undo";
import { insist, undoMany } from "../workspace/undo-many";
import { flip, setTaskDay, tickTask, writeDay } from "./todo-actions";

/** What was done to several things, not told yet: how many, and the way back. */
export interface Did {
  count: number;
  /** "Ticked 3 to-dos". */
  text: string;
  back: UndoAction["run"];
}

const many = (n: number) => `${n} ${n === 1 ? "to-do" : "to-dos"}`;

/** Ticks the to-dos, or unticks them, and says nothing. Each is in the state its row says. Null when none was changed. */
export async function flipAll(rows: readonly TaskRow[]): Promise<Did | null> {
  const told = await Promise.all(rows.map((row) => flip(row, undefined, true)));
  const done = told.flatMap((t) => (t ? [t.now] : []));
  if (done.length === 0) return null;
  const ticked = done.every((row) => row.done) ? "Ticked" : done.some((row) => row.done) ? "Changed" : "Unticked";
  return { count: done.length, text: `${ticked} ${many(done.length)}`, back: undoMany(done, { name: (row) => row.text, back: (row) => insist((say) => flip(row, say)), did: "were put back", gone: "was changed since" }) };
}

/** Gives the to-dos a day, or takes it away, and says nothing. `said` is the day in words. */
export async function putDays(rows: readonly TaskRow[], day: string | null, said: string): Promise<Did | null> {
  const put = (await Promise.all(rows.map(async (row) => ({ row, way: await writeDay(row, day) })))).flatMap(({ row, way }) => (way ? [{ row, back: way.back }] : []));
  if (put.length === 0) return null;
  return { count: put.length, text: `Set ${many(put.length)} to ${said}`, back: undoMany(put, { name: (p) => p.row.text, back: (p) => insist(p.back), did: "got the old day back", gone: "was changed since" }) };
}

const tell = (did: Did | null) => void (did && useWorkspace.getState().toast(did.text, { label: "Undo", run: did.back }));

/** Ticks several to-dos, or unticks them, with one notice and one Undo for all. */
export async function tickTasks(rows: readonly TaskRow[]): Promise<void> {
  if (rows.length < 2) return void (rows[0] && (await tickTask(rows[0])));
  tell(await flipAll(rows));
}

/** The same for the day of several to-dos. */
export async function setTaskDays(rows: readonly TaskRow[], day: string | null, said: string): Promise<void> {
  if (rows.length < 2) return void (rows[0] && (await setTaskDay(rows[0], day)));
  tell(await putDays(rows, day, said));
}
