// A card Home keeps in reserve, for the person who turns it on with
// Customize: the journal. It loads when asked for.

import { dayLine } from "../../lib/day-line";
import { longDay, soonDay } from "../../lib/dates";
import { useToday } from "../../lib/use-today";
import type { NoteMeta } from "../../lib/vault/types";
import { openMenuHandlers } from "../../shell/open-menu";
import { DashCard } from "../dashboard/DashCard";
import { SeeAll } from "../dashboard/Minis";
import { openOnClick } from "../dashboard/NoteRow";
import { useTaskList } from "../dashboard/task-rows";
import { useWorkspace } from "../workspace/store";
import { journalDays } from "../workspace/tree";
import { roveKeys } from "./roving";

export const ExtraCard = Journal;

/** Days shown under today's. */
const BEFORE = 3;

/** Today's page first, written or not, then the last few days, a line each. */
function Journal() {
  const days = useWorkspace((s) => journalDays(s.notes));
  const today = useToday();
  const rows = useTaskList();
  const line = (day: NoteMeta | undefined) => day && dayLine(day.excerpt, rows?.filter((row) => row.path === day.path) ?? []);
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
          <span className={`kasten-dash-row-title${written?.excerpt ? "" : " is-empty"}`}>{line(written) || "Write about today"}</span>
        </button>
        {earlier.map((day) => (
          <button key={day.path} type="button" data-rove="" className="kasten-dash-row" title={longDay(day.title)} onClick={openOnClick(day.path)} {...openMenuHandlers(day.path)}>
            <span className="kasten-home-day">{soonDay(day.title, today)}</span>
            <span className={`kasten-dash-row-title${day.excerpt ? "" : " is-empty"}`}>{line(day) || "Nothing written"}</span>
          </button>
        ))}
      </div>
    </DashCard>
  );
}
