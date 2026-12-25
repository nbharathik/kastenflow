// Two cards Home keeps in reserve, for the person who turns them on with
// Customize: the week ahead and the journal. They load when asked for, so
// Home's first paint carries neither.

import { useMemo } from "react";

import { dayFrom, longDay, soonDay } from "../../lib/dates";
import { useToday } from "../../lib/use-today";
import { openMenuHandlers } from "../../shell/open-menu";
import { canSubscribe } from "../calendar/external/api";
import { partsByDay } from "../calendar/external/external";
import { useExternalEvents } from "../calendar/external/store";
import { DashCard } from "../dashboard/DashCard";
import { SeeAll } from "../dashboard/Minis";
import { openOnClick } from "../dashboard/NoteRow";
import { useTaskList } from "../dashboard/task-rows";
import { useWorkspace } from "../workspace/store";
import { journalDays } from "../workspace/tree";
import { roveKeys } from "./roving";

export function ExtraCard({ id }: { id: "week" | "journal" }) {
  return id === "week" ? <Week /> : <Journal />;
}

/** "Mon" for a YYYY-MM-DD day. */
function weekday(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d).toLocaleDateString(undefined, { weekday: "short" });
}

/** The next seven days, each a button to its journal day, with the events and to-dos on it. */
function Week() {
  const rows = useTaskList();
  const today = useToday();
  // `today` is in the list so the week moves on when midnight passes.
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => dayFrom(i)), [today]);
  const events = useExternalEvents(days[0]!, days[6]!, canSubscribe());
  const todos = useMemo(() => {
    const out = new Map<string, number>();
    for (const row of rows ?? []) if (!row.done && row.due && days.includes(row.due)) out.set(row.due, (out.get(row.due) ?? 0) + 1);
    return out;
  }, [rows, days]);
  const meetings = useMemo(() => {
    const out = new Map<string, number>();
    for (const [day, parts] of partsByDay(events, days[0]!, days[6]!)) out.set(day, parts.length);
    return out;
  }, [events, days]);
  return (
    <DashCard title="This week" icon="calendar-days" actions={<SeeAll label="Calendar" run={() => useWorkspace.getState().go({ view: "calendar" })} />}>
      <div role="group" aria-label="The next seven days" className="kasten-week" data-rove-across="" onKeyDown={roveKeys}>
        {days.map((day) => {
          const t = todos.get(day) ?? 0;
          const e = meetings.get(day) ?? 0;
          const said = [e ? `${e} event${e === 1 ? "" : "s"}` : "", t ? `${t} to-do${t === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ");
          return (
            <button key={day} type="button" data-rove="" className={`kasten-week-day${day === today ? " is-today" : ""}`} aria-label={`${longDay(day)}${said ? `: ${said}` : ""}`} onClick={() => void useWorkspace.getState().openJournal(day)}>
              <span className="kasten-week-name">{weekday(day)}</span>
              <span className="kasten-week-date">{Number(day.slice(8))}</span>
              <span className="kasten-week-count">{t + e || ""}</span>
            </button>
          );
        })}
      </div>
    </DashCard>
  );
}

/** Days shown under today's. */
const BEFORE = 3;

/** Today's page first, written or not, then the last few days, a line each. */
function Journal() {
  const days = useWorkspace((s) => journalDays(s.notes));
  const today = useToday();
  const written = days.find((day) => day.title === today);
  const earlier = [...days]
    .filter((day) => day.title < today)
    .sort((a, b) => b.title.localeCompare(a.title))
    .slice(0, BEFORE);
  return (
    <DashCard title="Journal" icon="journal" actions={<SeeAll label="Journal" run={() => useWorkspace.getState().go({ view: "journal" })} />}>
      <div className="kasten-dash-rows" onKeyDown={roveKeys}>
        <button type="button" data-rove="" className="kasten-dash-row" onClick={() => void useWorkspace.getState().openJournal()}>
          <span className="kasten-home-day">{soonDay(today, today)}</span>
          <span className={`kasten-dash-row-title${written?.excerpt ? "" : " is-empty"}`}>{written?.excerpt || "Write about today"}</span>
        </button>
        {earlier.map((day) => (
          <button key={day.path} type="button" data-rove="" className="kasten-dash-row" title={longDay(day.title)} onClick={openOnClick(day.path)} {...openMenuHandlers(day.path)}>
            <span className="kasten-home-day">{soonDay(day.title, today)}</span>
            <span className={`kasten-dash-row-title${day.excerpt ? "" : " is-empty"}`}>{day.excerpt || "Nothing written"}</span>
          </button>
        ))}
      </div>
    </DashCard>
  );
}
