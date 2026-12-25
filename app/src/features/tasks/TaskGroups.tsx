// The Tasks list: to-dos in their groups, ticked in place.

import { useLayoutEffect, useMemo, useRef, type KeyboardEvent } from "react";

import { useFlip } from "../../lib/flip";
import { isDay, shortDay } from "../../lib/dates";
import { rowName } from "../../lib/repeat";
import type { TaskRow } from "../../lib/vault/types";
import { TaskDay } from "../dashboard/TaskDay";
import { rowKeys } from "../dashboard/task-rows";
import { openTodo, tickTask } from "../dashboard/todo-actions";
import { howFrom, howFromView, useWorkspace } from "../workspace/store";
import type { Grouping, TaskGroup } from "./filters";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { lineIcon } from "../../ui/glyph";
import { focusIsLost, giveFocus } from "../../ui/place";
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
  // A ticked to-do leaves the open ones, and the focus with it: it goes on to the one that takes its place.
  const list = useRef<HTMLDivElement>(null);
  const at = useRef(-1);
  useLayoutEffect(() => {
    if (at.current < 0 || !list.current || !focusIsLost()) return;
    const boxes = boxesIn(list.current);
    giveFocus(boxes[Math.min(at.current, boxes.length - 1)]);
  }, [groups]);
  useFlip(list, groups);
  if (rows && groups.length === 0) {
    return (
      <p className="py-12 text-center text-14 text-muted">
        {filtered ? "No to-dos match these filters." : `Nothing to do. Add one above, or type [] and a space on any page. @${today} gives it a day.`}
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
    <div
      ref={list}
      onKeyDown={moveBetweenTodos}
      onFocus={(event) => {
        at.current = boxesIn(event.currentTarget).indexOf(event.target as HTMLInputElement);
      }}
      onBlur={(event) => {
        // A box that is taken away says nothing here, or has nowhere to go.
        if (event.relatedTarget) at.current = -1;
      }}
    >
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

const boxesIn = (list: HTMLElement): HTMLInputElement[] => [...list.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];

/** ↑ and ↓ move between the to-dos' boxes, Home and End to the first and
 * last; Space ticks the one with focus, as a checkbox does, and Enter opens its page. */
function moveBetweenTodos(event: KeyboardEvent<HTMLDivElement>): void {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const target = event.target as HTMLElement;
  if (!(target instanceof HTMLInputElement) || target.type !== "checkbox") return;
  const boxes = boxesIn(event.currentTarget);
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
      <input type="checkbox" checked={row.done} aria-label={rowName(row)} onChange={() => void tickTask(row)} onKeyDown={(e) => e.key === "Enter" && !e.repeat && openTodo(row, howFromView(e))} />
      {/* For the pointer; from the keyboard Enter on the box does the same. */}
      <button type="button" tabIndex={-1} data-ahead={row.path} title={`Open ${row.title}`} onClick={(e) => openTodo(row, howFromView(e))} className="kasten-tasks-text">
        {rowName(row)}
      </button>
      <TaskDay row={row} today={today} className="kasten-tasks-due" />
      {by !== "page" && (
        <button type="button" data-ahead={row.path} onClick={(e) => openTodo(row, howFromView(e))} data-opens={row.path} className="kasten-tasks-from">
          <IconOrEmoji icon={isDay(row.title) ? lineIcon("journal") : row.icon || lineIcon("page")} /> {isDay(row.title) ? shortDay(row.title) : row.title}
        </button>
      )}
    </li>
  );
}
