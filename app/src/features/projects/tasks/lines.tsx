// The to-do lines (`- [ ]`) of a project's pages, for its board and its list
// of tasks: read from the list every dashboard shares, ticked in place.

import "../../dashboard/dashboard.css";
import "./lines.css";

import { memo, useMemo, useState, type MouseEvent } from "react";

import { Tick } from "../../../ui/Tick";
import { rowName } from "../../../lib/repeat";
import { TaskDay } from "../../dashboard/TaskDay";
import { byUrgency, listedDone, rowKeys, useTaskList, type ListedTask } from "../../dashboard/task-rows";
import { openTodo, tickTask } from "../../dashboard/todo-actions";
import { howFromView } from "../../workspace/store";
import { inFolder } from "../project-data";

export interface ProjectLines {
  /** The most urgent first. */
  open: ListedTask[];
  done: ListedTask[];
  /** They were not read yet. */
  loading: boolean;
}

/** The to-do lines of the project in `folder`, templates aside. */
export function useProjectLines(folder: string): ProjectLines {
  const rows = useTaskList();
  return useMemo(() => {
    const mine = (rows ?? []).filter(inFolder(folder)).sort(byUrgency);
    return { open: mine.filter((r) => !listedDone(r)), done: mine.filter(listedDone), loading: rows === null };
  }, [rows, folder]);
}

/** The words of a to-do without its day. */
export const wordsOf = (row: ListedTask): string => rowName(row);

/** Cards drawn at first. */
const SHOWN = 8;

const LineCard = memo(function LineCard({ row, today }: { row: ListedTask; today: string }) {
  return (
    <li className={`kasten-line-card${row.done ? " is-done" : ""}`}>
      <Tick checked={row.done} aria-label={wordsOf(row)} onChange={() => void tickTask(row)} />
      <span className="kasten-line-card-main">
        <span className="kasten-line-card-text">{wordsOf(row)}</span>
        <span className="kasten-line-card-facts">
          <TaskDay row={row} today={today} className="" />
          <button type="button" className="kasten-line-card-page" title={`Open ${row.title}`} onClick={(event: MouseEvent) => openTodo(row, howFromView(event))}>
            {row.title}
          </button>
        </span>
      </span>
    </li>
  );
});

/** To-do lines as small cards, for the foot of a board's column. */
export function BoardLines({ lines, today }: { lines: readonly ListedTask[]; today: string }) {
  const [all, setAll] = useState(false);
  const keys = useMemo(() => rowKeys(lines), [lines]);
  if (lines.length === 0) return null;
  const shown = all ? lines : lines.slice(0, SHOWN);
  return (
    <>
      <ul className="kasten-line-cards" aria-label="To-dos in pages">
        {shown.map((row) => (
          <LineCard key={keys.get(row)} row={row} today={today} />
        ))}
      </ul>
      {lines.length > SHOWN && (
        <button type="button" className="kasten-dash-more" onClick={() => setAll((a) => !a)}>
          {all ? "Show fewer" : `Show ${lines.length - SHOWN} more`}
        </button>
      )}
    </>
  );
}
