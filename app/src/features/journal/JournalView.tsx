import "./journal.css";

import { useEffect, useMemo, useRef, useState } from "react";

import { useToday } from "../../lib/use-today";
import type { TagSchema } from "../../lib/vault/types";
import { usePaneBar } from "../../shell/pane-bar";
import { dateItems, dateRanges } from "../calendar/dates";
import { useEventDrop } from "../calendar/external/use-event-drop";
import { useSchemas } from "../calendar/use-data";
import { dayDraft, placeKey } from "../workspace/drafts";
import { LazyNotePage } from "../workspace/page/LazyNotePage";
import { useTabId } from "../workspace/pane-context";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { Wait } from "../../ui/Wait";
import { useNarrow } from "../../lib/use-narrow";
import { BlankDay } from "./BlankDay";
import { DayList } from "./DayList";
import { dayMarks, dayOfPath, journalPath, pagesByDay } from "./feed";
import { pickDay } from "./pick-day";

const NO_SCHEMAS: readonly TagSchema[] = [];
/** A pane narrower than this has no room for the page and the days side by side. */
const BESIDE_MIN = 600;

/** The journal: one day as a full page,
 * today unless another is picked, and beside it the days with something in
 * them. Looking at a day makes no file. Days are places, so Back returns to the day before. */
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

  // Today opens as a page to write in, with no file behind it until the first
  // input makes one (drafts.ts). The day it opened on stays so past midnight.
  const page = note?.path ?? (day === today || day === openedOn ? dayDraft(day) : null);

  // Past midnight its tab says which day it is on, so that Journal goes to
  // the new day, and the day before and after are counted from the one shown.
  const tab = useTabId();
  useEffect(() => {
    if (path === undefined && openedOn !== today && tab !== null) useWorkspace.getState().settlePlace(tab, { view: "journal", path: journalPath(openedOn) });
  }, [path, openedOn, today, tab]);

  return (
    <div ref={root} className="kasten-journal">
      <div className="kasten-journal-main">
        <div className={`kasten-journal-page${drop.over ? " is-event-over" : ""}`} {...drop.props}>
          {/* One key for a day and the page it becomes, so the editor, its caret and the key just pressed go on in it. */}
          {page && client ? (
            <LazyNotePage key={placeKey(page)} client={client} path={page} />
          ) : page ? (
            <Wait view label="Opening the journal" />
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
