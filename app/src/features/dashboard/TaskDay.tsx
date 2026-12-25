// The day of a to-do in a list, in words ("Today 14:30", "Late · Fri, Oct 2"). Pressed, it
// is a date field in place; a to-do with no day shows a small calendar there
// while its row is in use.

import { Suspense, useRef, useState } from "react";

import { dueWords, stampDay } from "../../lib/dates";
import { todoName } from "../../lib/repeat";
import { warmLazy } from "../../lib/warm-lazy";
import type { TaskRow } from "../../lib/vault/types";
import { giveFocus } from "../../ui/place";
import { Icon } from "../../ui/Icon";
import { setTaskDay } from "./todo-actions";

// The field that reads a typed day loads with the first look at one: lists draw without it.
const [DateField, loadField] = warmLazy(() => import("../../ui/DateField").then((m) => m.DateField));
/** Only a head start: pressing the day asks again, and says when it cannot. */
const warm = () => void loadField().catch(() => {});

export function TaskDay({ row, today, className }: { row: TaskRow; today: string; className: string }) {
  // The to-do as it was when its field opened: the page may change while a day is typed.
  const [editing, setEditing] = useState<TaskRow | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const late = !row.done && row.due !== null && row.due < today;
  const words = row.due ? `${late ? "Late · " : ""}${dueWords(row.due, today, row.at)}` : "";
  const look = `${className} kasten-task-day${late ? " is-late" : row.due === today ? " is-today" : ""}${row.due ? "" : " is-none"}`;
  if (editing) {
    return (
      <Suspense fallback={<span className={look}>{words}</span>}>
        <DateField
          autoFocus
          value={editing.due ?? ""}
          label={`Day of “${todoName(editing.text)}”`}
          className="kasten-task-day-field"
          onChange={(day) => void setTaskDay(editing, day)}
          onLeave={(how) => {
            setEditing(null);
            if (how !== "blur") requestAnimationFrame(() => giveFocus(button.current));
          }}
        />
      </Suspense>
    );
  }
  return (
    <button
      ref={button}
      type="button"
      className={look}
      aria-label={row.due ? `Change the day of “${todoName(row.text)}”: ${words}` : `Give “${todoName(row.text)}” a day`}
      title={row.due ? `${stampDay(row.due)}. Click to change it` : "Give it a day"}
      onPointerEnter={warm}
      onFocus={warm}
      onClick={() => setEditing(row)}
    >
      {words || <Icon name="calendar" className="size-3.5" />}
    </button>
  );
}
