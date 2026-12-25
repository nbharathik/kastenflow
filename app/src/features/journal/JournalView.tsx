import "./journal.css";

import { useEffect, useMemo, useRef, useState } from "react";

import { useToday } from "../../lib/use-today";
import type { TagSchema } from "../../lib/vault/types";
import { usePaneBar } from "../../shell/pane-bar";
import { dateItems, dateRanges } from "../calendar/dates";
import { useEventDrop } from "../calendar/external/use-event-drop";
import { useSchemas } from "../calendar/use-data";
import { LazyNotePage } from "../workspace/page/LazyNotePage";
import { useTabId } from "../workspace/pane-context";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { useNarrow } from "../../lib/use-narrow";
import { BlankDay } from "./BlankDay";
import { DayList } from "./DayList";
import { dayMarks, dayOfPath, journalPath, pagesByDay } from "./feed";
import { pickDay } from "./pick-day";

const NO_SCHEMAS: readonly TagSchema[] = [];
/** A pane narrower than this has no room for the page and the days side by side. */
const BESIDE_MIN = 600;

/** The journal: one day as a full page,
 * today unless another is picked, and beside it every earlier day to
 * scroll through. Days are places, so Back returns to the day before. */
export function JournalView({ path }: { path?: string }) {
  const notes = useWorkspace((s) => s.notes);
  const client = useWorkspace((s) => s.client);
  const schemas = useSchemas(client) ?? NO_SCHEMAS;
  const today = useToday();
  // Opened on today, it stays on that day past midnight: the page being
  // written never changes under the writer.
  const [openedOn, setOpenedOn] = useState(today);
  if (path !== undefined && openedOn !== today) setOpenedOn(today);
  const day = dayOfPath(path, openedOn);
  const pages = useMemo(() => pagesByDay(notes), [notes]);
  const marks = useMemo(() => dayMarks(notes, dateItems(notes, schemas), dateRanges(notes, schemas)), [notes, schemas]);
  const note = pages.get(day);
  const root = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(root, BESIDE_MIN);
  const beside = usePrefs((s) => s.journalDays);
  // In a narrow pane the days lie over the page, only when asked for and until one is picked.
  const [over, setOver] = useState(false);
  const listOpen = narrow ? over : beside;
  const showDays = (open: boolean) => (narrow ? setOver(open) : usePrefs.getState().set({ journalDays: open }));
  usePaneBar({
    actions: [{ id: "days", label: listOpen ? "Hide the days" : "Show the days", icon: listOpen ? "peek-close" : "peek-side", quiet: true, onSelect: () => showDays(!listOpen) }],
  });
  // An event of a subscribed calendar dropped on the page makes a note for its day.
  const drop = useEventDrop(day);

  // Past midnight its tab says which day it is on, so that Journal goes to
  // the new day, and the day before and after are counted from the one shown.
  const tab = useTabId();
  useEffect(() => {
    if (path === undefined && openedOn !== today && tab !== null) useWorkspace.getState().settlePlace(tab, { view: "journal", path: journalPath(openedOn) });
  }, [path, openedOn, today, tab]);

  // Today's page exists as soon as the journal opens; other days only
  // once someone writes in them.
  useEffect(() => {
    if (day === today) void useWorkspace.getState().ensureJournal(today);
  }, [day, today]);

  return (
    <div ref={root} className="kasten-journal">
      <div className="kasten-journal-main">
        <div className={`kasten-journal-page${drop.over ? " is-event-over" : ""}`} {...drop.props}>
          {note && client ? (
            <LazyNotePage key={note.path} client={client} path={note.path} />
          ) : day === today ? (
            <p className="kasten-note-message">Opening today…</p>
          ) : (
            <BlankDay day={day} />
          )}
        </div>
      </div>
      {listOpen && (
        <DayList
          today={today}
          current={day}
          pages={pages}
          marks={marks}
          onClose={narrow ? () => setOver(false) : undefined}
          onPick={(picked, how) => {
            pickDay(picked, how);
            setOver(false);
          }}
        />
      )}
    </div>
  );
}
