// The Tasks list: to-dos in their groups, ticked in place.

import { useMemo, useRef, type KeyboardEvent } from "react";

import { useFlip } from "../../lib/flip";
import { isDay, shortDay } from "../../lib/dates";
import { withoutDay } from "../../lib/repeat";
import type { TaskRow } from "../../lib/vault/types";
import { TaskDay } from "../dashboard/TaskDay";
import { rowKeys } from "../dashboard/task-rows";
import { tickTask } from "../dashboard/todo-actions";
import { howFrom, howFromView, useWorkspace } from "../workspace/store";
import type { Grouping, TaskGroup } from "./filters";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { lineIcon } from "../../ui/glyph";
import { useReveal } from "../../ui/useReveal";

interface Props {
  rows: TaskRow[] | null;
  groups: TaskGroup[];
  by: Grouping;
  today: string;
  /** Whether a filter narrows the list, for what an empty one says. */
  filtered: boolean;
}

export function TaskGroups({ rows, groups, by, today, filtered }: Props) {
  const { openPath } = useWorkspace.getState();
  const keys = useMemo(() => rowKeys(rows), [rows]);
  // Thousands of to-dos draw in steps, as the reader scrolls to them.
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  const { shown, more } = useReveal(total);
  const list = useRef<HTMLDivElement>(null);
  useFlip(list, groups);
  if (rows && groups.length === 0) {
    return (
      <p className="py-12 text-center text-14 text-muted">
        {filtered ? "No to-dos match these filters." : `Nothing to do. Type [] and a space on any page to add a to-do. @${today} gives it a day, and “every monday” at its end brings it back.`}
      </p>
    );
  }
  // A group's count is all its to-dos, even while only some are drawn.
  const totals = new Map(groups.map((g) => [g.key, g.rows.length]));
  let left = shown;
  const drawn = groups.flatMap((g) => {
    if (left <= 0) return [];
    const some = g.rows.slice(0, left);
    left -= some.length;
    return [{ ...g, rows: some }];
  });
  return (
    <div ref={list} onKeyDown={moveBetweenTodos}>
      {drawn.map((g) => (
        <section key={g.key} className="kasten-tasks-group" aria-label={g.label}>
          <div data-flip={`group ${g.key}`} className="kasten-tasks-group-head">
            {g.path ? (
              <button type="button" data-ahead={g.path} onClick={(e) => openPath(g.path!, howFrom(e))} className="kasten-tasks-group-title">
                {g.icon && <IconOrEmoji icon={g.icon} />}
                {g.label}
              </button>
            ) : (
              <h2 className={`kasten-tasks-group-title${g.tone === "late" ? " is-late" : g.tone === "today" ? " is-today" : ""}`}>
                {g.icon && <IconOrEmoji icon={g.icon} />}
                {g.label}
              </h2>
            )}
            <span className="kasten-tasks-count">{totals.get(g.key) ?? g.rows.length}</span>
          </div>
          <ul className="kasten-tasks-list">
            {g.rows.map((row) => (
              <Row key={keys.get(row)} flip={keys.get(row)} row={row} by={by} today={today} />
            ))}
          </ul>
        </section>
      ))}
      {shown < total && <div ref={more} aria-hidden className="h-px" />}
    </div>
  );
}

/** ↑ and ↓ move between the to-dos' boxes, Home and End to the first and
 * last; Space ticks the one with focus, as a checkbox does. */
function moveBetweenTodos(event: KeyboardEvent<HTMLDivElement>): void {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const target = event.target as HTMLElement;
  if (!(target instanceof HTMLInputElement) || target.type !== "checkbox") return;
  const boxes = [...event.currentTarget.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  const at = boxes.indexOf(target);
  const next = event.key === "Home" ? 0 : event.key === "End" ? boxes.length - 1 : at + (event.key === "ArrowDown" ? 1 : -1);
  const box = boxes[Math.max(0, Math.min(boxes.length - 1, next))];
  if (!box) return;
  event.preventDefault();
  box.focus();
  box.scrollIntoView?.({ block: "nearest" });
}

function Row({ row, by, today, flip }: { row: TaskRow; flip: string | undefined; by: Grouping; today: string }) {
  return (
    <li data-flip={flip} className={`kasten-tasks-row${row.done ? " is-done" : ""}`}>
      <input type="checkbox" checked={row.done} aria-label={row.text} onChange={() => void tickTask(row)} />
      <span className="kasten-tasks-text">{row.due ? withoutDay(row.text) : row.text}</span>
      <TaskDay row={row} today={today} className="kasten-tasks-due" />
      {by !== "page" && (
        <button type="button" data-ahead={row.path} onClick={(e) => useWorkspace.getState().openPath(row.path, howFromView(e))} className="kasten-tasks-from">
          <IconOrEmoji icon={isDay(row.title) ? lineIcon("journal") : row.icon || lineIcon("page")} /> {isDay(row.title) ? shortDay(row.title) : row.title}
        </button>
      )}
    </li>
  );
}
