// The day of a to-do in a list, in words ("Today", "Late · 2 Oct"). Pressed, it
// is a date field in place; a to-do with no day shows a small calendar there
// while its row is in use.

import { useRef, useState } from "react";

import { nearDay, stampDay } from "../../lib/dates";
import { withoutDay } from "../../lib/repeat";
import type { TaskRow } from "../../lib/vault/types";
import { DateField } from "../../ui/DateField";
import { giveFocus } from "../../ui/place";
import { Icon } from "../../ui/Icon";
import { useWorkspace } from "../workspace/store";
import { setTaskDay } from "./todo-actions";

export function TaskDay({ row, today, className }: { row: TaskRow; today: string; className: string }) {
  const [editing, setEditing] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const late = !row.done && row.due !== null && row.due < today;
  if (editing) {
    return (
      <DateField
        autoFocus
        value={row.due ?? ""}
        label={`Day of “${withoutDay(row.text)}”`}
        className="kasten-task-day-field"
        onChange={(day) => void setTaskDay(row, day)}
        onLeave={(how) => {
          setEditing(false);
          if (how !== "blur") requestAnimationFrame(() => giveFocus(button.current));
        }}
        onUnread={(text) => useWorkspace.getState().toast(`“${text}” is no day that can be read, so nothing was changed`, "failed")}
      />
    );
  }
  const words = row.due ? `${late ? "Late · " : ""}${nearDay(row.due, today)}${row.at ? ` ${row.at}` : ""}` : "";
  return (
    <button
      ref={button}
      type="button"
      className={`${className} kasten-task-day${late ? " is-late" : row.due === today ? " is-today" : ""}${row.due ? "" : " is-none"}`}
      aria-label={row.due ? `Change the day of “${withoutDay(row.text)}”: ${words}` : `Give “${withoutDay(row.text)}” a day`}
      title={row.due ? `${stampDay(row.due)}. Click to change it` : "Give it a day"}
      onClick={() => setEditing(true)}
    >
      {words || <Icon name="calendar" className="size-3.5" />}
    </button>
  );
}
