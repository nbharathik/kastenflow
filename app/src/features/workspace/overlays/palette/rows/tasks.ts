// Open to-dos whose words hold what was typed. They come from the list the
// dashboards share, so they are there as soon as that has been read.

import { isoDay, nearDay } from "../../../../../lib/dates";
import type { TaskRow } from "../../../../../lib/vault/types";
import { lineIcon } from "../../../../../ui/glyph";
import { byUrgency } from "../../../../dashboard/task-rows";
import { readable } from "../../../names";
import { openAt } from "../../../page/jump";
import type { PaletteRow } from "../types";
import type { PaletteInput } from "./input";
import { marksIn } from "./marks";

const SHOWN = 4;

const cache = new WeakMap<readonly TaskRow[], { row: TaskRow; lower: string }[]>();

/** The open ones in lower case, made once per list. */
function openTasks(rows: readonly TaskRow[]) {
  let open = cache.get(rows);
  if (!open) {
    open = rows.filter((r) => !r.done).map((row) => ({ row, lower: row.text.toLowerCase() }));
    cache.set(rows, open);
  }
  return open;
}

export function taskRows({ tasks, now }: Pick<PaletteInput, "tasks" | "now">, q: string): PaletteRow[] {
  if (!tasks || q.length < 2) return [];
  const words = q.toLowerCase().split(/\s+/);
  const today = isoDay(new Date(now));
  return openTasks(tasks)
    .filter(({ lower }) => words.every((w) => lower.includes(w)))
    .map(({ row }) => row)
    .sort(byUrgency)
    .slice(0, SHOWN)
    .map((row) => {
      const label = readable(row.text);
      return {
        key: `task:${row.path}:${row.line}`,
        icon: lineIcon("circle"),
        label,
        marks: marksIn(label, q),
        detail: row.title,
        fact: row.due ? nearDay(row.due, today) : undefined,
        path: row.path,
        // The page opens at the to-do: its own words are what is looked for there.
        run: (how) => openAt(row.path, { find: [row.text, label] }, how),
      };
    });
}
