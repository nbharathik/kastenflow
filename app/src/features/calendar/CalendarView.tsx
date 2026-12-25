import "../pages/editor/styles/tokens.css";
import "./calendar.css";
import "./grid.css";
import "./chips.css";
import "./bars.css";
import "./days.css";
import "./external/external.css";
import "./external/hours.css";

import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent } from "react";

import { useFlip, useNow } from "../../lib/flip";
import { dayFrom } from "../../lib/dates";
import { useToday } from "../../lib/use-today";
import { say } from "../../lib/say";
import type { NoteMeta, TaskRow } from "../../lib/vault/types";
import { EmptyState } from "../../ui/States";
import { ViewFrame } from "../../ui/ViewFrame";
import { useNoteHome } from "../tags/home";
import { notesWith } from "../tags/model";
import { MadeContext } from "../tags/use-membership";
import { usePlaceState } from "../workspace/place-state";
import { CALENDAR_SHOW, usePrefs } from "../workspace/prefs";
import { howFromView, useWorkspace } from "../workspace/store";
import { ActionsContext, type Adding, type CalendarActions, type Dragged } from "./actions";
import { addOnDay } from "./add";
import { AgendaList } from "./AgendaList";
import { addDays, byDay, dateItems, dateRanges, daysIn, itemsBy, weekOf, type DateItem } from "./dates";
import { canSubscribe } from "./external/api";
import { EventPopoverProvider } from "./external/EventPopoverProvider";
import { partsByDay } from "./external/external";
import { HourWeek } from "./external/HourWeek";
import { useHoursPref } from "./external/hours-pref";
import { makeEventNote } from "./external/meeting-note";
import { STALE_MINUTES, useExternalEvents, useFeeds } from "./external/store";
import { AwayLine, SmallBar, Switches } from "./Header";
import { clampEnd, itemId, landing, periodDays, periodTitle, shiftAnchor, withMoves, withRangeMoves, type Mode } from "./layout";
import { MonthGrid } from "./MonthGrid";
import { daysOf, elsewhere, elsewhereLabel, openingDay } from "./opening";
import { PlanList } from "./plan/PlanList";
import { placeDragged, placeTask } from "./plan/place";
import { usePlanPref } from "./plan/pref";
import { rangeId, rangesBetween, type DateRange } from "./ranges";
import { comingBack } from "./repeats";
import { ShowMenu } from "./ShowMenu";
import { useSteady } from "./steady";
import { useDatedTasks, useDayMentions, useJournalPages, useMadeByDay, useSchemas, useTagColors } from "./use-data";
import { taskId, useDrag, type Carried } from "./use-drag";
import { useGridKeys } from "./use-grid-keys";
import { itemTarget, rangeTarget, useMoves } from "./use-moves";
import { WeekGrid } from "./WeekGrid";

const MODE_KEY = "kasten.calendar";
const NO_TASKS: TaskRow[] = [];
const NO_ITEMS: DateItem[] = [];
const NO_RANGES: DateRange[] = [];
const NO_NOTES: NoteMeta[] = [];
const NO_JOURNALS = new Map<string, never>();
const SHOW_MENU = <ShowMenu />;
const SCOPED_SHOW = { ...CALENDAR_SHOW, journal: false, tasks: false, mentions: false, made: false };

/** A tag database's calendar: only this tag's notes, placed by one of its
 * date properties, with no to-dos or journal days. */
export interface CalendarScope {
  tag: string;
  date?: string;
  /** Its pages are not one tag's: only `date` says which of their properties is a day. */
  own?: boolean;
  /** Makes the page a day's "+" adds, with these property values. */
  add?(title: string, props: Record<string, unknown>): Promise<NoteMeta | null>;
  /** The notes its view shows, its filters applied; else every note
   * carrying the tag. */
  notes?: readonly NoteMeta[];
  /** What its view's filters ask of a new note. */
  fill?: Record<string, unknown>;
  /** The properties that are days here though no tag says so, beside the usual ones. */
  dates?: readonly string[];
}

const MODES: readonly Mode[] = ["month", "week", "agenda"];

function loadMode(): Mode {
  try {
    const saved = localStorage.getItem(MODE_KEY) as Mode;
    return MODES.includes(saved) ? saved : "month";
  } catch {
    return "month";
  }
}

function saveMode(mode: Mode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {
    // The view is a convenience; losing it is fine.
  }
}

/** The Calendar: the whole
 * app by day. A month, a week or an agenda of every note with a date
 * property, every to-do that names a day, each day's journal, the notes
 * that mention a day and, if asked, the notes made on it; Show chooses.
 * Dragging a note to another day, or Alt+arrows on it, changes that
 * property through the core. A click on a day shows its journal; its "+"
 * adds a to-do, a task, a note or a page on it. The day the keys are on is
 * the `anchor`: the period shown is the one it is in. */
export function CalendarView({ scope }: { scope?: CalendarScope }) {
  const client = useWorkspace((s) => s.client);
  const everything = useWorkspace((s) => s.notes);
  const scopeTag = scope?.tag;
  const scopeDate = scope?.date;
  const scopeNotes = scope?.notes;
  const scopeDates = scope?.dates;
  // A tag database's calendar shows its notes by date, and nothing else.
  const chosen = usePrefs((s) => s.calendarShow);
  const show = scopeTag ? SCOPED_SHOW : chosen;
  const notes = useMemo(() => scopeNotes ?? (scopeTag ? notesWith(everything, scopeTag) : everything), [everything, scopeTag, scopeNotes]);
  const schemas = useSchemas(client);
  const colors = useTagColors(schemas);
  const allTasks = useDatedTasks();
  // Only the days, before the list is put in order: a tag's pages have no tree of their own yet.
  const allJournals = useJournalPages(useMemo(() => (notes === everything ? notes : notes.filter((n) => n.kind === "journal")), [notes, everything]));
  const tasks = show.tasks ? allTasks : allTasks && NO_TASKS;
  const journals = show.journal ? allJournals : NO_JOURNALS;
  const moves = useMoves();
  const home = useNoteHome();
  const madeHere = useContext(MadeContext);
  // Moves on at midnight, and after a sleep or a clock change.
  const today = useToday();

  const [chosenMode, setMode] = useState<Mode>(loadMode);
  // A tag database's calendar has no agenda of its own.
  const mode: Mode = scope && chosenMode === "agenda" ? "month" : chosenMode;
  const [anchor, setAnchor] = usePlaceState(`calendar day ${scope?.tag ?? ""}`, today);
  // A tag database's calendar begins where its pages are; from then on the period is the person's.
  const [opened, setOpened] = usePlaceState(`calendar opened ${scope?.tag ?? ""}`, false);
  const [adding, setAdding] = useState<Adding | null>(null);
  const [expanded, setExpanded] = usePlaceState<string | null>(`calendar open ${scope?.tag ?? ""}`, null);
  const [pinned, setPinned] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const focusNext = useRef<string | null>(null);

  // Every dated item and range once: what is drawn is these, narrowed; whether there is anything at all is these too.
  const allRanges = useMemo(() => (schemas ? dateRanges(notes, schemas) : NO_RANGES), [notes, schemas]);
  const allItems = useMemo(() => {
    const found = schemas ? dateItems(notes, schemas) : NO_ITEMS;
    return scopeDates?.length ? itemsBy(notes, scopeDates, found, allRanges) : found;
  }, [notes, schemas, scopeDates, allRanges]);
  const own = scope?.own === true;
  const items = useMemo(() => {
    if (own && scopeDate) return daysIn(notes, scopeDate);
    const found = show.dated ? allItems : NO_ITEMS;
    return scopeDate ? found.filter((item) => item.key === scopeDate) : found;
  }, [allItems, scopeDate, show.dated, own, notes]);
  const ranges = useMemo(() => {
    if (own && scopeDate) return NO_RANGES;
    const found = show.dated ? allRanges : NO_RANGES;
    return scopeDate ? found.filter((range) => range.startKey === scopeDate || range.endKey === scopeDate) : found;
  }, [allRanges, scopeDate, show.dated, own]);
  const shown = useMemo(() => withMoves(items, moves.pending), [items, moves.pending]);
  const shownRanges = useMemo(() => withRangeMoves(ranges, moves.pending), [ranges, moves.pending]);
  const itemsByDay = useSteady(useMemo(() => byDay(shown), [shown]));
  const tasksByDay = useSteady(useMemo(() => byDay((tasks ?? NO_TASKS).map((task) => ({ ...task, day: task.due! }))), [tasks]));
  const weekStart = usePrefs((s) => s.weekStart);
  // The same days for every day of a period, so that going from day to day draws only the two.
  const start = mode === "week" ? weekOf(anchor, weekStart)[0]! : `${anchor.slice(0, 7)}-01`;
  const days = useMemo(() => periodDays(start, mode, weekStart), [start, mode, weekStart]);
  const first = days[0]![0]!;
  const last = days.at(-1)!.at(-1)!;
  const periodRanges = useMemo(() => rangesBetween(shownRanges, first, last), [shownRanges, first, last]);
  const ghosts = useSteady(useMemo(() => comingBack(tasks ?? NO_TASKS, first, last, today), [tasks, first, last, today]));
  const mentions = useDayMentions(client, first, last, notes, show.mentions);
  const made = useMadeByDay(notes, first, last, show.made);
  // Events of the subscribed calendars: read-only, not in a tag database's calendar.
  const externalEvents = useExternalEvents(first, last, !scopeTag);
  const events = useMemo(() => partsByDay(externalEvents, first, last), [externalEvents, first, last]);
  const [hours, toggleHours] = useHoursPref();
  const [plan, togglePlan] = usePlanPref();
  const dated = useMemo(() => new Set([...items, ...ranges].map(({ path }) => path)), [items, ranges]);
  const count = dated.size;
  const undated = useMemo(() => (scopeTag && schemas ? notes.filter((n) => !dated.has(n.path)) : NO_NOTES), [scopeTag, schemas, notes, dated]);
  const loading = schemas === null || tasks === null;
  // Nothing on any day, whatever Show hides: the empty state explains.
  const anyDated = allItems.length > 0 || allRanges.length > 0;
  const empty = !loading && (scopeTag ? items.length === 0 && ranges.length === 0 : !anyDated && (allTasks?.length ?? 0) === 0 && allJournals.size === 0 && externalEvents.length === 0);

  // Before the first paint with its pages: no other month shows first.
  const spots = useMemo(() => (scopeTag ? daysOf(items, ranges) : []), [scopeTag, items, ranges]);
  useLayoutEffect(() => {
    if (!scopeTag || schemas === null || opened) return;
    setOpened(true);
    setAnchor(openingDay(spots, today));
  }, [scopeTag, schemas, opened, spots, today, setOpened, setAnchor]);
  const month = anchor.slice(0, 7);
  const away = useMemo(() => (mode === "month" ? elsewhere(spots, `${month}-01`, `${month}-31`) : elsewhere(spots, first, last)), [spots, mode, month, first, last]);

  // Opening the Calendar looks at the subscribed calendars not asked for lately.
  useEffect(() => {
    if (!scopeTag && canSubscribe()) void useFeeds.getState().refresh(STALE_MINUTES);
  }, [scopeTag]);

  // Handlers read the latest state from here, so `actions` never changes.
  const latest = useRef({ shown, shownRanges, days, schemas, tasks: allTasks, move: moves.move, mode, scope, journals: allJournals, home, made: madeHere });
  useLayoutEffect(() => {
    latest.current = { shown, shownRanges, days, schemas, tasks: allTasks, move: moves.move, mode, scope, journals: allJournals, home, made: madeHere };
  });

  // Which way the page turned last: the new one slides in from there.
  const [turned, setTurned] = useState({ mode, start, way: 0, n: 0 });
  if (turned.mode !== mode || turned.start !== start) setTurned({ mode, start, way: turned.mode !== mode ? 0 : start > turned.start ? 1 : -1, n: turned.n + 1 });

  // Going to another period or view; a field or popover left open belongs to the old one.
  const nav = useMemo(() => {
    const show = (next: string | ((day: string) => string)) => {
      setAnchor(next);
      setAdding(null);
      setExpanded(null);
    };
    return {
      show,
      turn: (step: 1 | -1) => show((day) => shiftAnchor(day, latest.current.mode, step, dayFrom(0))),
      today: () => show(dayFrom(0)),
      setMode: (next: Mode) => {
        setMode(next);
        saveMode(next);
        setAdding(null);
        setExpanded(null);
      },
    };
  }, [setAnchor]);

  const drag = useDrag({
    find: (carried: Carried): Dragged | undefined => {
      if (carried.kind === "item") {
        const item = latest.current.shown.find((i) => itemId(i) === carried.id);
        return item && { kind: "item", item };
      }
      if (carried.kind === "task") {
        const task = latest.current.tasks?.find((t) => taskId(t) === carried.id);
        return task && { kind: "task", task };
      }
      const range = latest.current.shownRanges.find((r) => rangeId(r) === carried.id);
      if (!range) return undefined;
      return carried.kind === "end" ? { kind: "end", range } : { kind: "range", range, from: carried.from ?? range.start };
    },
    drop: (dragged, day, at) => {
      setExpanded(null);
      if (dragged.kind === "task" || dragged.kind === "page" || (dragged.kind === "item" && day === null)) return placeDragged(dragged, day, at);
      if (day === null) return;
      if (dragged.kind === "item") return latest.current.move(itemTarget(dragged.item), [day]);
      const { start, end } = landing(dragged, day);
      latest.current.move(rangeTarget(dragged.range), [start, end]);
    },
    // An event of a subscribed calendar makes a note for the day; the calendar is never written.
    event: (dropped, day) => {
      setExpanded(null);
      void makeEventNote(dropped, day);
    },
    turn: nav.turn,
  });

  // A chip that gets another day slides there, and those around it make room; another period is simply there.
  const drawn = useMemo(() => ({ itemsByDay, tasksByDay, periodRanges }), [itemsByDay, tasksByDay, periodRanges]);
  useFlip(root, drawn, useNow(days) !== days);

  // A chip moved by keyboard lands in another cell: focus follows it there.
  useLayoutEffect(() => {
    const id = focusNext.current;
    if (!id || !root.current) return;
    const chip = [...root.current.querySelectorAll<HTMLElement>("[data-chip]")].find((el) => el.dataset.chip === id);
    if (!chip) return;
    focusNext.current = null;
    if (document.activeElement !== chip) chip.focus();
  });

  const actions = useMemo<CalendarActions>(() => {
    const ws = () => useWorkspace.getState();
    return {
      ...drag.actions,
      // A page from the calendar peeks over it (Settings: where pages open).
      open: (path, how) => ws().openPath(path, typeof how === "string" ? how : howFromView(how)),
      // The day's journal peeks too; a day nobody wrote in offers to start.
      openDay: (day, event) => {
        const page = latest.current.journals.get(day);
        if (page) ws().openPath(page.path, howFromView(event));
        else void ws().openJournal(day, howFromView(event));
      },
      writeDay: async (day) => {
        const path = await ws().ensureJournal(day);
        if (path) ws().openPath(path, "peek");
      },
      addOn: (day, kind = "task") => {
        setAdding(day ? { day, kind } : null);
        if (day) setExpanded(null);
      },
      add: async (day, kind, title) => {
        const { scope: within, schemas: known, home: where } = latest.current;
        const added = await addOnDay(kind, day, title, { scope: within, schemas: known, home: where, made: latest.current.made });
        // A page opens to be written in; its field has done its work.
        if (added && kind === "page" && !within) setAdding(null);
        return added;
      },
      expand: (day) => setExpanded(day),
      placeTask: (task, day, at) => {
        const id = taskId(task);
        // Moved by its own keys: the focus goes with it.
        if (day !== null && (document.activeElement as HTMLElement | null)?.dataset.chip === id) {
          setPinned(id);
          setExpanded(null);
          focusNext.current = id;
          if (!latest.current.days.some((week) => week.includes(day))) nav.show(day);
        }
        void placeTask(task, day, at);
      },
      nudge: (item, days) => {
        const to = addDays(item.day, days);
        const id = itemId(item);
        latest.current.move(itemTarget(item), [to], true);
        setPinned(id);
        setExpanded(null);
        focusNext.current = id;
        if (!latest.current.days.some((week) => week.includes(to))) nav.show(to);
      },
      nudgeRange: (range, days, end) => {
        const start = end ? range.start : addDays(range.start, days);
        const last = end ? clampEnd(range.start, addDays(range.end, days)) : addDays(range.end, days);
        const id = rangeId(range);
        latest.current.move(rangeTarget(range), [start, last], true);
        setPinned(id);
        setExpanded(null);
        focusNext.current = id;
        // Follow it when it leaves the days shown altogether.
        const shownDays = latest.current.days;
        if (last < shownDays[0]![0]! || start > shownDays.at(-1)!.at(-1)!) nav.show(start);
      },
    };
  }, [drag.actions, nav]);

  // After the effect above, which knows better where the focus belongs.
  const focusDay = useGridKeys(root, {
    mode,
    current: anchor,
    go: (day) => {
      nav.show(day);
      focusDay(day);
    },
    open: (day) => {
      if (mode !== "month") return false;
      actions.expand(day);
      return true;
    },
    add: (day) => {
      setAnchor(day);
      actions.addOn(day, scope ? "task" : "todo");
    },
    setMode: nav.setMode,
    hours: toggleHours,
    plan: togglePlan,
    scoped: Boolean(scope),
  });
  /** What has the focus says which day the keys go on from, where that does not turn the page. */
  const onFocus = (event: FocusEvent<HTMLElement>) => {
    const day = event.target.closest<HTMLElement>("[data-day]")?.dataset.day;
    if (day && day !== anchor && (mode === "week" || day.slice(0, 7) === anchor.slice(0, 7))) setAnchor(day);
  };

  const title = periodTitle(start, mode, weekStart);
  const named = useRef(title);
  useEffect(() => {
    if (named.current !== title) say(title, { about: "calendar" });
    named.current = title;
  }, [title]);

  const grid = {
    days,
    today,
    items: itemsByDay,
    tasks: tasksByDay,
    ghosts,
    ranges: periodRanges,
    journals,
    mentions,
    made,
    events,
    colors,
    lit: drag.lit,
    adding,
    expanded,
    dragging: drag.dragging,
    pinned,
    scopeTag: scopeTag ?? null,
    current: anchor,
  };
  const carrying = drag.dragging !== null;
  const switches = { mode, dragging: carrying, drag: drag.actions, onMode: nav.setMode, onStep: nav.turn, onToday: nav.today };
  const middle = useMemo(
    () => <Switches mode={mode} dragging={carrying} drag={drag.actions} onMode={nav.setMode} onStep={nav.turn} onToday={nav.today} />,
    [mode, carrying, drag.actions, nav],
  );
  const inWeek = mode === "week" && !scope;
  const body = (
    <div ref={root} className={`kasten-cal${scope ? " is-embedded" : ""}`} aria-busy={loading} data-dragging={carrying ? "" : undefined}>
      {scope && <SmallBar title={title} undated={undated} open={actions.open} {...switches} />}
      {scope && !loading && (empty ? <p className="kasten-cal-quiet">No page has a {scopeDate ? `“${scopeDate}”` : "date"} yet. Double-click a day to add one.</p> : away && <AwayLine label={elsewhereLabel(away)} onGo={() => nav.show(away.day)} />)}
      {empty && !scope && (
        <EmptyState
          title="Nothing on the calendar yet"
          action={{ label: "New task today", run: () => (setAnchor(today), setAdding({ day: today, kind: "task" })) }}
        />
      )}
      <div className="kasten-cal-main">
        {inWeek && plan && <PlanList week={days[0]!} onClose={togglePlan} />}
        <div className="kasten-cal-sheet" data-turn={turned.n === 0 ? undefined : turned.n % 2} style={{ "--way": turned.way } as CSSProperties} onFocus={onFocus}>
          {mode === "month" ? <MonthGrid {...grid} month={start.slice(0, 7)} /> : mode === "week" ? hours ? <HourWeek {...grid} /> : <WeekGrid {...grid} /> : <AgendaList key={start} {...grid} />}
        </div>
      </div>
    </div>
  );
  return (
    <ActionsContext.Provider value={actions}>
      <EventPopoverProvider>
        {scope ? (
          body
        ) : (
          <ViewFrame
            title={title}
            width="full"
            path={[{ id: "period", label: title }]}
            count={count || undefined}
            middle={middle}
            aside={SHOW_MENU}
            actions={
              inWeek
                ? [
                    { id: "hours", label: "Hours", icon: "clock", keys: "H", active: hours, onSelect: toggleHours },
                    { id: "plan", label: "Plan", icon: "todo", keys: "P", active: plan, onSelect: togglePlan },
                  ]
                : undefined
            }
          >
            {body}
          </ViewFrame>
        )}
      </EventPopoverProvider>
    </ActionsContext.Provider>
  );
}
