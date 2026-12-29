// The days a repeating to-do comes back on, shown faintly after its own: one
// line in a page says them all, so only the first of them can be ticked or
// moved. Pure.

import { addDays, dayFrom } from "../../lib/dates";
import { nextDay, repeatOf } from "../../lib/repeat";
import type { TaskRow } from "../../lib/vault/types";

/** The to-dos that come back on each day from `first` to `last`. The days are counted from the to-do's own, as ticking it
 * does, and none is before tomorrow: one that is late does not come back in the past. */
export function comingBack(tasks: readonly TaskRow[], first: string, last: string, today = dayFrom()): Map<string, TaskRow[]> {
  const out = new Map<string, TaskRow[]>();
  const before = addDays(first, -1);
  const from = before > today ? before : today;
  for (const task of tasks) {
    // Most to-dos do not repeat: the word is looked for before the rule is read.
    if (task.done || !task.due || !/every/i.test(task.text)) continue;
    const repeat = repeatOf(task.text);
    if (!repeat) continue;
    for (let day = nextDay(repeat, task.due, from); day <= last; day = nextDay(repeat, task.due, day)) {
      const there = out.get(day);
      if (there) there.push(task);
      else out.set(day, [task]);
    }
  }
  return out;
}
