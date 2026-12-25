// The day of a to-do in a list, in words ("Today", "Late · 2 Oct"). Pressed, it
// is a date field in place; a to-do with no day shows a small calendar there
// while its row is in use.

import { useRef, useState } from "react";

import { soonDay, stampDay } from "../../lib/dates";
import { withoutDay } from "../../lib/repeat";
import type { TaskRow } from "../../lib/vault/types";
import { laterPart } from "../../lib/later";
import { giveFocus } from "../../ui/place";
import { Icon } from "../../ui/Icon";
import { setTaskDay } from "./todo-actions";

/** With it come the calendar and the reading of typed days. */
const DateField = laterPart(() => import("../../ui/DateField").then((m) => m.DateField));

export function TaskDay({ row, today, className }: { row: TaskRow; today: string; className: string }) {
  // The to-do as it was when its field opened: the page may change while a day is typed.
  const [editing, setEditing] = useState<TaskRow | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const late = !row.done && row.due !== null && row.due < today;
  const words = row.due ? `${late ? "Late · " : ""}${soonDay(row.due, today)}${row.at ? ` ${row.at}` : ""}` : "";
  const shown = (
    <button
      ref={button}
      type="button"
      className={`${className} kasten-task-day${late ? " is-late" : row.due === today ? " is-today" : ""}${row.due ? "" : " is-none"}`}
      aria-label={row.due ? `Change the day of “${withoutDay(row.text)}”: ${words}` : `Give “${withoutDay(row.text)}” a day`}
      title={row.due ? `${stampDay(row.due)}. Click to change it` : "Give it a day"}
      onClick={() => setEditing(row)}
    >
      {words || <Icon name="calendar" className="size-3.5" />}
    </button>
  );
  if (!editing) return shown;
  return (
    <DateField
      waiting={shown}
      autoFocus
      value={editing.due ?? ""}
      label={`Day of “${withoutDay(editing.text)}”`}
      className="kasten-task-day-field"
      onChange={(day) => void setTaskDay(editing, day)}
      onLeave={(how) => {
        setEditing(null);
        if (how !== "blur") requestAnimationFrame(() => giveFocus(button.current));
      }}
    />
  );
}
