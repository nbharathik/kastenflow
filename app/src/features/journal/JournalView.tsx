import "./journal.css";

import { useEffect, useMemo, useRef, useState } from "react";

import { useToday } from "../../lib/use-today";
import type { NoteMeta, TagSchema } from "../../lib/vault/types";
import { usePaneBar } from "../../shell/pane-bar";
import { dateItems, dateRanges } from "../calendar/dates";
import { useEventDrop } from "../calendar/external/use-event-drop";
import { useSchemas } from "../calendar/use-data";
import { dayDraft, placeKey } from "../workspace/drafts";
import { LazyNotePage } from "../workspace/page/LazyNotePage";
import { useTabId } from "../workspace/pane-context";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";
import { treeOf } from "../workspace/tree";
import { Wait } from "../../ui/Wait";
import { lazyNow } from "../../lib/lazy-now";
import { useNarrow } from "../../lib/use-narrow";
import { BlankDay } from "./BlankDay";
import { DayList } from "./DayList";
import { dayOfPath, journalOf, journalPath, journalPlace } from "./day-path";
import { dayMarks, pagesByDay } from "./feed";
import { pickDay } from "./pick-day";

const JournalTabs = lazyNow(() => import("./project/JournalTabs").then((m) => m.JournalTabs));
const ProjectGone = lazyNow(() => import("../projects/overview/ProjectGone").then((m) => m.ProjectGone));

const NO_SCHEMAS: readonly TagSchema[] = [];
/** A pane narrower than this has no room for the page and the days side by side. */
const BESIDE_MIN = 600;

/** The journal, the vault's or a project's: one day as a full page,
 * today unless another is picked, and beside it the days with something in
 * them. Looking at a day makes no file. Days are places, so Back returns to the day before. */
export function JournalView({ path }: { path?: string }) {
  const folder = journalOf(path);
  const project = useWorkspace((s) => (folder === null ? undefined : treeOf(s.notes).projectNote.get(folder)));
  if (folder !== null && !project) return <ProjectGone />;
  // Each journal is a place of its own, also where one follows another in a tab.
  return <Journal key={folder ?? ""} path={path} project={project} />;
}

/** `project`: the page of the project whose journal it is; none for the vault's own. */
function Journal({ path, project }: { path?: string; project?: NoteMeta }) {
  const folder = project?.project ?? null;
  const all = useWorkspace((s) => s.notes);
  // The month of a project's journal marks what happened in the project.
  const notes = useMemo(() => (folder === null ? all : all.filter((n) => n.project === folder)), [all, folder]);
  const client = useWorkspace((s) => s.client);
  const schemas = useSchemas(client) ?? NO_SCHEMAS;
  const today = useToday();
  // Opened on today, it stays on that day past midnight: the page being
  // written never changes under the writer.
  const onToday = path === journalPlace(folder).path;
  const [openedOn, setOpenedOn] = useState(today);
  if (!onToday && openedOn !== today) setOpenedOn(today);
  const day = dayOfPath(path, openedOn);
  const pages = useMemo(() => pagesByDay(notes, folder), [notes, folder]);
  const marks = useMemo(() => dayMarks(notes, dateItems(notes, schemas), dateRanges(notes, schemas), folder), [notes, schemas, folder]);
  const note = pages.get(day);
  const root = useRef<HTMLDivElement>(null);
  const narrow = useNarrow(root, BESIDE_MIN);
  const beside = usePrefs((s) => s.journalDays);
  // In a narrow pane the days lie over the page, only when asked for and until one is picked.
  const [over, setOver] = useState(false);
  const listOpen = narrow ? over : beside;
  const showDays = (open: boolean) => (narrow ? setOver(open) : usePrefs.getState().set({ journalDays: open }));
  usePaneBar({
    actions: [{ id: "days", label: listOpen ? "Hide the days" : "Show the days", icon: listOpen ? "peek-close" : "peek-side", onSelect: () => showDays(!listOpen) }],
  });
  // An event of a subscribed calendar dropped on the page makes a note for its day.
  const drop = useEventDrop(day);

  // Today opens as a page to write in, with no file behind it until the first
  // input makes one (drafts.ts). The day it opened on stays so past midnight.
  const page = note?.path ?? (day === today || day === openedOn ? dayDraft(day, folder) : null);

  // Past midnight its tab says which day it is on, so that Journal goes to
  // the new day, and the day before and after are counted from the one shown.
  const tab = useTabId();
  useEffect(() => {
    if (onToday && openedOn !== today && tab !== null) useWorkspace.getState().settlePlace(tab, { view: "journal", path: journalPath(openedOn, folder) });
  }, [onToday, openedOn, today, tab, folder]);

  return (
    <div ref={root} className="kasten-journal">
      {project && (
        <div className="kasten-journal-tabs">
          <JournalTabs project={project} />
        </div>
      )}
      <div className="kasten-journal-body">
        <div className="kasten-journal-main">
          <div className={`kasten-journal-page${drop.over ? " is-event-over" : ""}`} {...drop.props}>
            {/* One key for a day and the page it becomes, so the editor, its caret and the key just pressed go on in it. */}
            {page && client ? (
              <LazyNotePage key={placeKey(page)} client={client} path={page} />
            ) : page ? (
              <Wait view label="Opening the journal" />
            ) : (
              <BlankDay day={day} project={folder} />
            )}
          </div>
        </div>
        {listOpen && (
          <DayList
            project={folder}
            today={today}
            current={day}
            pages={pages}
            marks={marks}
            onClose={narrow ? () => setOver(false) : undefined}
            onPick={(picked, how) => {
              pickDay(picked, how, folder);
              setOver(false);
            }}
          />
        )}
      </div>
    </div>
  );
}
