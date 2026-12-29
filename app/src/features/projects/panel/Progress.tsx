// The Progress and Upcoming dates sections: how many of the project's tasks
// are done, what is late and what this week holds, and the days that come up.

import { useEffect, useMemo, useState } from "react";

import { nearDay } from "../../../lib/dates";
import { useToday } from "../../../lib/use-today";
import type { NoteMeta, TagSchema, TaskRow } from "../../../lib/vault/types";
import { DashCard, DashEmpty, MoreToggle } from "../../dashboard/DashCard";
import { useTaskList } from "../../dashboard/task-rows";
import { useTags } from "../../tags/store";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { inFolder } from "../project-data";
import { comingOf, progressOf } from "./data";
import { LinkList, type Link } from "./LinkList";

/** The project's to-do lines; null until they are read. */
function useLines(folder: string): readonly TaskRow[] | null {
  const rows = useTaskList();
  return useMemo(() => rows && rows.filter(inFolder(folder)), [rows, folder]);
}

export function Progress({ folder }: { folder: string }) {
  const notes = useWorkspace((s) => s.notes);
  const weekStart = usePrefs((p) => p.weekStart);
  const today = useToday();
  const rows = useLines(folder);
  const now = useMemo(() => rows && progressOf(notes, rows, folder, today, weekStart), [notes, rows, folder, today, weekStart]);
  const all = now ? now.done + now.left : 0;
  const share = now && all > 0 ? Math.round((now.done / all) * 100) : 0;
  return (
    <DashCard title="Progress" icon="circle-check">
      {now === null ? (
        <DashEmpty>Counting the tasks…</DashEmpty>
      ) : all === 0 ? (
        <DashEmpty>No tasks yet. Quick add makes one, or type [] on any page of the project.</DashEmpty>
      ) : (
        <>
          <div className="kasten-dash-progress">
            <span className="kasten-dash-track" role="progressbar" aria-label="Tasks done" aria-valuemin={0} aria-valuemax={100} aria-valuenow={share}>
              <span style={{ transform: `scaleX(${share / 100})` }} />
            </span>
            <em>{share}%</em>
          </div>
          <ul className="kasten-projpanel-counts" aria-label="Tasks">
            <li>
              <b>{now.done}</b> done
            </li>
            <li>
              <b>{now.left}</b> left
            </li>
            <li data-late={now.overdue > 0 ? "" : undefined}>
              <b>{now.overdue}</b> overdue
            </li>
            <li>
              <b>{now.week}</b> due this week
            </li>
          </ul>
        </>
      )}
    </DashCard>
  );
}

const NO_SCHEMAS: readonly TagSchema[] = [];
/** The days listed before "Show all". */
const SHOWN = 6;

export function Upcoming({ project, folder }: { project: NoteMeta; folder: string }) {
  const notes = useWorkspace((s) => s.notes);
  const schemas = useTags((s) => s.schemas) ?? NO_SCHEMAS;
  const today = useToday();
  const rows = useLines(folder);
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);
  const coming = useMemo(() => comingOf(notes, rows ?? [], schemas, folder, today), [notes, rows, schemas, folder, today]);
  const items = useMemo<Link[]>(
    () =>
      (all ? coming : coming.slice(0, SHOWN)).map(({ id, path, title, icon, day, what }) => ({
        id,
        path,
        title,
        icon,
        facts: `${what ? `${what.charAt(0).toUpperCase()}${what.slice(1)} ` : ""}${nearDay(day, today)}`,
      })),
    [coming, all, today],
  );
  return (
    <DashCard title="Upcoming dates" icon="calendar">
      {items.length === 0 ? <DashEmpty>No dates ahead. A Due or Date property, or a to-do with a day, shows here.</DashEmpty> : <LinkList label={`Dates in ${project.title}`} items={items} />}
      <MoreToggle total={coming.length} shown={SHOWN} open={all} onToggle={() => setAll((a) => !a)} />
    </DashCard>
  );
}
