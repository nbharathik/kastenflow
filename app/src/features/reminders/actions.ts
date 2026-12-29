// What a reminder's buttons do. Each is one change of the to-do's own line
// with one Undo; the reminder goes at once, and a change that is refused says so.

import { dayFrom, isoDay } from "../../lib/dates";
import type { TaskRow } from "../../lib/vault/types";
import { placeTask } from "../calendar/plan/place";
import { tickTasks } from "../dashboard/task-changes";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { setDesktopPrefs } from "../workspace/views/settings/desktop";
import { openSettingsAt } from "../workspace/views/settings/jump";
import { letGo, useReminders } from "./store";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function done(row: TaskRow): Promise<boolean> {
  letGo(row);
  return tickTasks({ todos: [row], pages: [] }, true);
}

/** The day and the hour an hour from now, which may be tomorrow's. */
export function inAnHour(now = new Date()): { day: string; at: string } {
  const then = new Date(now.getTime() + 3_600_000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return { day: isoDay(then), at: `${pad(then.getHours())}:${pad(then.getMinutes())}` };
}

/** To another day; without `at` it keeps its hour. */
export function move(row: TaskRow, day: string, at?: string | null): Promise<boolean> {
  letGo(row);
  return placeTask(row, day, at);
}

export const later = (row: TaskRow): Promise<boolean> => {
  const { day, at } = inAnHour();
  return move(row, day, at);
};

export const tomorrow = (row: TaskRow): Promise<boolean> => move(row, dayFrom(1));

/** What was picked or typed in the date field: a day, or a day with an hour. */
export function toDay(row: TaskRow, value: string): Promise<boolean> {
  const [day, at] = value.split("T");
  return move(row, day!, at?.slice(0, 5) ?? null);
}

/** Lets go of the to-dos that were ticked, moved or taken away meanwhile, and follows the ones that only stand elsewhere on their page. */
export async function lookAgain(): Promise<void> {
  const { client, notes } = useWorkspace.getState();
  if (!client) return;
  const paths = [...new Set(useReminders.getState().due.map((row) => row.path))];
  const now = new Map<TaskRow, TaskRow | null>();
  for (const path of paths) {
    const tasks = await client.noteTasks(path).then(
      (found) => found.tasks,
      // Not read this time: it stays, unless the page is gone.
      () => (noteAt(notes, path) ? null : []),
    );
    if (!tasks) continue;
    for (const row of useReminders.getState().due) {
      if (row.path !== path) continue;
      const open = tasks.filter((t) => !t.done && t.due === row.due && t.at === row.at);
      const there = open.find((t) => t.text === row.text) ?? open.find((t) => t.line === row.line);
      now.set(row, there ? { ...row, line: there.line, text: there.text } : null);
    }
  }
  useReminders.setState(({ due }) => {
    const next = due.flatMap((row) => {
      const found = now.get(row);
      if (found === null) return [];
      return found && (found.line !== row.line || found.text !== row.text) ? [found] : [row];
    });
    return next.length === due.length && next.every((row, i) => row === due[i]) ? {} : { due: next };
  });
}

/** The answer to the one question; it is not asked again. */
export async function answer(reminders: boolean): Promise<void> {
  useReminders.setState({ ask: false });
  const { toast } = useWorkspace.getState();
  try {
    const { remindBefore } = await setDesktopPrefs({ reminders });
    if (!reminders) return;
    const when = remindBefore === 0 ? "at their time" : `${remindBefore} minutes before`;
    toast(`Reminders of to-dos are on, ${when}`, { label: "Settings", run: () => openSettingsAt("desktop.reminders") });
  } catch (err) {
    toast(message(err), "failed");
  }
}
