// The day of a to-do in a list, in words ("Today", "Late · 2 Oct"). Pressed, it
// is a date field in place; a to-do with no day shows a small calendar there.

import { useRef, useState } from "react";

import { dueBrief, dueWords, stampDay } from "../../lib/dates";
import { rowName } from "../../lib/repeat";
import type { TaskRow } from "../../lib/vault/types";
import { laterPart } from "../../lib/later";
import { giveFocus } from "../../ui/place";
import { Icon } from "../../ui/Icon";
import { setTaskDay } from "./todo-actions";

/** With it come the calendar and the reading of typed days. */
const DateField = laterPart(() => import("../../ui/DateField").then((m) => m.DateField));

/** `brief`: in a narrow list, the day in as few characters as it takes; one that has passed is red and says nothing more. */
export function TaskDay({ row, today, className, brief = false }: { row: TaskRow; today: string; className: string; brief?: boolean }) {
  // The to-do as it was when its field opened: the page may change while a day is typed.
  const [editing, setEditing] = useState<TaskRow | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const late = !row.done && row.due !== null && row.due < today;
  const words = row.due ? `${late ? "Late · " : ""}${dueWords(row.due, today, row.at)}` : "";
  const shown = (
    <button
      ref={button}
      type="button"
      className={`${className} kasten-task-day${late ? " is-late" : row.due === today ? " is-today" : ""}${row.due ? "" : " is-none"}`}
      aria-label={row.due ? `Change the day of “${rowName(row)}”: ${words}` : `Give “${rowName(row)}” a day`}
      title={row.due ? `${stampDay(row.due)}. Click to change it` : "Give it a day"}
      onClick={() => setEditing(row)}
    >
      {(brief && row.due ? dueBrief(row.due, today, row.at) : words) || <Icon name="calendar" className="size-3.5" />}
    </button>
  );
  if (!editing) return shown;
  return (
    <DateField
      waiting={shown}
      autoFocus
      value={editing.due ?? ""}
      label={`Day of “${rowName(editing)}”`}
      className="kasten-task-day-field"
      onChange={(day) => void setTaskDay(editing, day)}
      onLeave={(how) => {
        setEditing(null);
        if (how !== "blur") requestAnimationFrame(() => giveFocus(button.current));
      }}
    />
  );
}
