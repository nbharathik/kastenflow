// To-dos or pages that fit a question, always up to date, as rows of the app.
// One stop for Tab: the arrows move, Enter opens, Space ticks.

import "./data.css";

import { memo, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { isDay, nearDay, shortDay, stampDay } from "../../../../lib/dates";
import { withoutDay } from "../../../../lib/repeat";
import type { NoteMeta } from "../../../../lib/vault/types";
import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { rowKeys, type ListedTask } from "../../../dashboard/task-rows";
import { tickTask } from "../../../dashboard/todo-actions";
import { iconOf, titleOf } from "../../../workspace/names";
import { changedOn, limitOf, nothing } from "../../data/query";
import { useQuestion } from "../../data/use-query";
import { useWidget, type PartProps } from "../host";
import { More, opens, Quiet } from "./live-bits";

export const ListPart = memo(function ListPart({ part }: PartProps) {
  const { host } = useWidget();
  const root = useRef<HTMLDivElement>(null);
  const { question, tasks, pages, problem, today } = useQuestion(part, host, root);
  const found = tasks ?? pages;
  const shown = (found ?? []).slice(0, limitOf(part));
  const keys = useMemo(() => rowKeys(tasks as ListedTask[] | null), [tasks]);
  const titled = useId();

  const [at, setAt] = useState(0);
  const current = Math.min(at, Math.max(0, shown.length - 1));
  const rows = () => [...(root.current?.querySelectorAll<HTMLElement>(".kasten-w-item-main") ?? [])];
  const inside = useRef(false);
  // The row in use may leave the list (ticked, or its page went): the one in its place takes the focus.
  useLayoutEffect(() => {
    const { activeElement, body } = document;
    if (inside.current && (activeElement === null || activeElement === body)) rows()[current]?.focus();
  }, [found, current]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const to = { ArrowDown: current + 1, ArrowUp: current - 1, Home: 0, End: shown.length - 1 }[e.key];
    if (to !== undefined) rows()[Math.max(0, Math.min(shown.length - 1, to))]?.focus();
    else if (e.key === " " && tasks) {
      if (!e.repeat) void tickTask(tasks[current]!);
    } else return;
    // The page round the list has its own use for these keys.
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div ref={root} className="kasten-w-list">
      {(part.title || shown.length > 0) && (
        <div className="kasten-w-head">
          <span id={titled} className="kasten-w-title">
            {part.title || (question.show === "tasks" ? "Tasks" : "Pages")}
          </span>
          {found && found.length > 0 && <span className="kasten-w-count">{found.length}</span>}
        </div>
      )}
      {problem || (found && found.length === 0) ? (
        <Quiet>{problem ?? nothing(question)}</Quiet>
      ) : (
        <ul
          className="kasten-w-items"
          aria-labelledby={titled}
          aria-busy={found === null || undefined}
          onKeyDown={onKeyDown}
          onFocus={(e) => {
            inside.current = true;
            const row = (e.target as HTMLElement).closest("li");
            const index = row ? [...row.parentElement!.children].indexOf(row) : -1;
            if (index >= 0) setAt(index);
          }}
          onBlur={() => (inside.current = false)}
        >
          {tasks
            ? (shown as ListedTask[]).map((task, i) => <TaskItem key={keys.get(task)} task={task} today={today} here={task.path === host.pagePath} current={i === current} />)
            : (shown as NoteMeta[]).map((note, i) => <PageItem key={note.path} note={note} today={today} current={i === current} />)}
        </ul>
      )}
      {!problem && found && <More count={found.length - shown.length} question={question} />}
    </div>
  );
});

function TaskItem({ task, today, here, current }: { task: ListedTask; today: string; here: boolean; current: boolean }) {
  const words = task.due ? withoutDay(task.text) : task.text;
  const page = isDay(task.title) ? shortDay(task.title) : task.title;
  const late = !task.done && task.due !== null && task.due < today;
  const day = task.due ? `${late ? "Late · " : ""}${nearDay(task.due, today)}${task.at ? ` ${task.at}` : ""}` : "";
  return (
    <li className={`kasten-w-item${task.done ? " is-done" : ""}`}>
      <input type="checkbox" tabIndex={-1} checked={task.done} aria-label={`Done: ${words}`} onChange={() => void tickTask(task)} />
      <button type="button" className="kasten-w-item-main" tabIndex={current ? 0 : -1} aria-keyshortcuts="Space" title={`Open ${page}`} {...opens(task.path)}>
        <span className="kasten-w-item-text">{words || "Empty to-do"}</span>
        {day && (
          <span className={`kasten-w-item-day${late ? " is-late" : ""}`} title={stampDay(task.due)}>
            {day}
          </span>
        )}
        {!here && <span className="kasten-w-item-page">{page}</span>}
      </button>
    </li>
  );
}

function PageItem({ note, today, current }: { note: NoteMeta; today: string; current: boolean }) {
  const day = changedOn(note);
  return (
    <li className="kasten-w-item">
      <span className="kasten-w-item-icon" aria-hidden="true">
        <IconOrEmoji icon={iconOf(note)} />
      </span>
      <button type="button" className="kasten-w-item-main" tabIndex={current ? 0 : -1} title={titleOf(note)} {...opens(note.path)}>
        <span className="kasten-w-item-text">{titleOf(note)}</span>
        {day && (
          <span className="kasten-w-item-day" title={`Last changed ${stampDay(day)}`}>
            {nearDay(day, today)}
          </span>
        )}
      </button>
    </li>
  );
}
