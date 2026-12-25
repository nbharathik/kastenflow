// What is ahead, for Home's line of figures and its next dates: counts of the
// to-dos, and the events and dated to-dos to come, in order. Pure.

import type { NoteMeta, TaskRow } from "../../lib/vault/types";
import { withoutDay } from "../../lib/repeat";
import type { EventPart } from "../calendar/external/types";
import { listedDone, type ListedTask } from "../dashboard/task-rows";
import { entriesOf } from "../tasks/entries";

export interface NextDate {
  key: string;
  day: string;
  /** `HH:MM`, or null for a whole day or a to-do without a time. */
  time: string | null;
  title: string;
  /** What it is: an event of a calendar, or a to-do of a page. */
  of: { kind: "event"; part: EventPart } | { kind: "todo"; row: TaskRow };
}

const open = (row: ListedTask) => !listedDone(row) && !row.path.startsWith("templates/");

/** What is open and due on `today`, and what is over: the to-dos in pages and the task pages, as the Tasks view lists them. */
export function dueCounts(rows: readonly ListedTask[], notes: readonly NoteMeta[], today: string): { due: number; overdue: number } {
  let [due, overdue] = [0, 0];
  for (const entry of entriesOf(rows, notes)) {
    if (entry.done || entry.due === null || entry.due > today) continue;
    if (entry.due === today) due++;
    else overdue++;
  }
  return { due, overdue };
}

/** The dates after `today`, the soonest first; on one day whole days first, then by time. An event over several days
 * counts once, on the first of them to come. */
export function nextDates(rows: readonly ListedTask[], parts: ReadonlyMap<string, readonly EventPart[]>, today: string): NextDate[] {
  const out: NextDate[] = [];
  const seen = new Set<string>();
  for (const day of [...parts.keys()].sort()) {
    for (const part of day > today ? parts.get(day)! : []) {
      const once = `${part.event.calendar}/${part.event.id}`;
      if (seen.has(once)) continue;
      seen.add(once);
      out.push({ key: part.key, day, time: part.at, title: part.event.title, of: { kind: "event", part } });
    }
  }
  for (const row of rows) {
    if (row.due !== null && row.due > today && open(row)) out.push({ key: `${row.path}:${row.line}`, day: row.due, time: row.at ?? null, title: withoutDay(row.text), of: { kind: "todo", row } });
  }
  const when = (d: NextDate) => `${d.day} ${d.time ?? ""}`;
  return out.sort((a, b) => (when(a) < when(b) ? -1 : when(a) > when(b) ? 1 : a.title.localeCompare(b.title)));
}
