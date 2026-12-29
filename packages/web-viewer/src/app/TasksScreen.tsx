// Every to-do of the vault by when it is due. They are ticked on the
// computer; here they are read, and lead to the note they stand in.

import { useState } from "react";

import { journalDay } from "../core/note";
import { dayName, groupTasks, type TaskRow } from "../core/vault";
import { useSession, useToday } from "./context";
import { Empty, Group, Icon, Long, Row, Segmented } from "./parts";
import { Screen, StatusLine } from "./Screen";

/** A to-do without its day, which stands at the end of the row. */
function dayless({ text, due, at }: TaskRow): string {
  if (!due) return text;
  const without = text.replace(new RegExp(`\\s*(?:📅\\s*|@)?${due}(?:\\s+${at || "\\d{1,2}:\\d{2}"})?(?![\\w:-])`), "").trim();
  return without || text;
}

export function TasksScreen() {
  const vault = useSession((s) => s.vault);
  const today = useToday();
  const [show, setShow] = useState<"open" | "done">("open");
  const tasks = vault.tasks(show === "done");
  const placeOf = (task: TaskRow) => {
    const note = vault.at(task.path);
    return note?.kind === "journal" && journalDay(note) ? `Journal, ${dayName(journalDay(note), today)}` : task.title;
  };
  const groups = show === "done" ? [{ name: "Done", late: false, tasks: tasks.sort((a, b) => (b.due ?? "").localeCompare(a.due ?? "")) }] : groupTasks(tasks, today);
  return (
    <Screen
      route={{ at: "tasks" }}
      title="Tasks"
      side={
        <Segmented
          label="Which tasks"
          options={[
            { value: "open", label: "Open" },
            { value: "done", label: "Done" },
          ]}
          value={show}
          onChange={setShow}
        />
      }
    >
      <StatusLine />
      {tasks.length === 0 && <Empty icon="tasks" title={show === "open" ? "Nothing left to do" : "Nothing done yet"} />}
      {groups.map(
        (group) =>
          group.tasks.length > 0 && (
            <Group key={group.name} name={group.name} count={group.tasks.length} late={group.late}>
              <Long items={group.tasks}>
                {(task) => (
                  <Row
                    key={task.key}
                    to={{ at: "note", id: task.path }}
                    icon={<span className={`ring${task.done ? " done" : ""}`} aria-hidden="true">{task.done && <Icon name="check" />}</span>}
                    title={<span className={task.done ? "struck" : undefined}>{dayless(task)}</span>}
                    under={placeOf(task) || undefined}
                    side={task.due ? <time dateTime={task.due} className={group.late ? "late" : undefined}>{`${dayName(task.due, today)}${task.at ? ` ${task.at}` : ""}`}</time> : undefined}
                  />
                )}
              </Long>
            </Group>
          ),
      )}
    </Screen>
  );
}
