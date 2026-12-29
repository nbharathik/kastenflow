import { useEffect, useMemo, useState } from "react";

import { formatCount } from "../../lib/format-count";
import type { TagSchema, TaskRow } from "../../lib/vault/types";
import { Disclosure } from "../../ui/Disclosure";
import { activityByDay, dateItems, dateRanges } from "../calendar/dates";
import { partsByDay } from "../calendar/external/external";
import { useExternalEvents } from "../calendar/external/store";
import { rangesBetween } from "../calendar/ranges";
import { useSchemas } from "../calendar/use-data";
import { useWorkspace } from "../workspace/store";
import { OnThisDay } from "./OnThisDay";

const NO_SCHEMAS: readonly TagSchema[] = [];
const NO_TASKS: readonly TaskRow[] = [];

/** Below a journal day, folded into one toggle:
 * what is under way, what is due, and the notes made or edited that day.
 * The toggle's title counts them, so a glance says whether to open it. Below a
 * day of a project's journal (`project`, its folder) it is what is in the project. */
export function DayActivity({ day, project = null }: { day: string; project?: string | null }) {
  const all = useWorkspace((s) => s.notes);
  const notes = useMemo(() => (project === null ? all : all.filter((n) => n.project === project)), [all, project]);
  const client = useWorkspace((s) => s.client);
  const schemas = useSchemas(client) ?? NO_SCHEMAS;
  const [tasks, setTasks] = useState<readonly TaskRow[]>(NO_TASKS);
  // Events of the subscribed calendars on this day (none in the browser preview): of the person's own day, and of no project.
  const happening = useExternalEvents(day, day, project === null);
  const events = useMemo(() => partsByDay(happening, day, day).get(day) ?? [], [happening, day]);

  useEffect(() => {
    if (!client) return;
    const timer = setTimeout(() => client.tasks().then(setTasks, () => {}), 300);
    return () => clearTimeout(timer);
  }, [client, notes]);

  const found = useMemo(() => {
    const activity = activityByDay(notes).get(day);
    return {
      ongoing: rangesBetween(dateRanges(notes, schemas), day, day),
      due: dateItems(notes, schemas).filter((item) => item.day === day),
      tasks: tasks.filter((t) => t.due === day && !t.done && (project === null || t.path.startsWith(`projects/${project}/`))),
      made: activity?.created ?? [],
      edited: activity?.edited ?? [],
    };
  }, [notes, schemas, tasks, day, project]);

  const parts = [
    [events.length, events.length === 1 ? "event" : "events"],
    [found.ongoing.length, "ongoing"],
    [found.due.length + found.tasks.length, "due"],
    [found.made.length, "made"],
    [found.edited.length, "edited"],
  ] as const;
  const summary = parts.filter(([n]) => n > 0).map(([n, what]) => `${formatCount(n)} ${what}`);
  if (summary.length === 0) return null;
  return (
    <Disclosure id="journal.on-this-day" title="On this day" meta={summary.join(" · ")}>
      <OnThisDay day={day} {...found} events={events} />
    </Disclosure>
  );
}
