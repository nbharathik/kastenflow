// The weeks that hold a day of the month, sharing the height. Each week row
// lays its ranges out as bars in lanes under the day numbers; each cell then
// lists its first entries in the lines the lanes leave and "N more", takes
// drops, and adds from its "+". A click on a cell's free space shows the
// day's journal. Cells show as many lines as the height leaves room for.

import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type RefObject } from "react";

import { atOnce } from "../../lib/at-once";
import type { DayMention, NoteMeta, TaskRow } from "../../lib/vault/types";
import { useCalendarActions, type AddKind, type Adding, type CalendarActions } from "./actions";
import { BarLayer } from "./Bar";
import { EntryChip, entryKey } from "./Chip";
import { weekdayNames, type DateItem } from "./dates";
import { AddMenu, DayNumber, DayPopover, JournalLink, QuickAdd, dayNumber } from "./DayParts";
import { dayWords } from "./grid-keys";
import { barsOver, fitBars, weekBars } from "./lanes";
import type { EventPart } from "./external/types";
import { countDay, dayEntries, fit, fullDay, type Entry } from "./layout";
import type { DateRange } from "./ranges";
import { usePrefs } from "../workspace/prefs";

/** Lines a month cell shows before "N more" until its height is known, and at most. */
export const MONTH_LINES = 3;
const MAX_LINES = 12;
/** A cell's own height besides its lines (number row, padding, border), and a line's (grid.css). */
const CELL_CHROME = 31;
const LINE = 24;
/** Under a tag database's calendar, whose page scrolls (calendar.css). */
const BELOW = 32;

export interface GridProps {
  days: string[][];
  today: string;
  items: ReadonlyMap<string, DateItem[]>;
  tasks: ReadonlyMap<string, TaskRow[]>;
  /** Repeating to-dos on the days they come back. */
  ghosts: ReadonlyMap<string, TaskRow[]>;
  /** The ranges that touch the days shown, by start. */
  ranges: readonly DateRange[];
  journals: ReadonlyMap<string, NoteMeta>;
  /** Notes that link a day, and notes made on it, by day (Show chooses). */
  mentions: ReadonlyMap<string, DayMention[]>;
  made: ReadonlyMap<string, NoteMeta[]>;
  /** Events of the subscribed calendars, by day: read-only. */
  events: ReadonlyMap<string, EventPart[]>;
  colors: ReadonlyMap<string, string>;
  /** The days a dragged chip or range would cover, dropped where it is. */
  lit: { start: string; end: string } | null;
  adding: Adding | null;
  expanded: string | null;
  /** What is being dragged, by id. */
  dragging: string | null;
  /** A chip or range kept in sight whatever its place (moved by keyboard). */
  pinned: string | null;
  /** A tag database's calendar: its tag. Its days add a note with the tag,
   * and a click on one does not open the journal. */
  scopeTag: string | null;
  /** The day the keys are on: the grid's one stop in the Tab order. */
  current: string;
}

/** A click on a day's own free space, not on anything in it: shows the
 * day's journal (not in a tag database's calendar). */
export function onDayClick(actions: CalendarActions, day: string, scopeTag: string | null) {
  return (event: MouseEvent<HTMLElement>) => {
    if (scopeTag || (event.target as Element).closest("button, a, input, [role='button'], [role='dialog'], [role='menu']")) return;
    actions.openDay(day, event);
  };
}

/** Whether a drop would cover `day`. */
const isLit = (lit: GridProps["lit"], day: string) => lit !== null && lit.start <= day && day <= lit.end;

/** A day's classes while a drop would cover it: lit, and where the lit days
 * begin and end in its week, so they read as one outlined stretch. */
export function litClass(lit: GridProps["lit"], week: readonly string[], col: number): string {
  if (!isLit(lit, week[col]!)) return "";
  const start = col === 0 || !isLit(lit, week[col - 1]!);
  const end = col === week.length - 1 || !isLit(lit, week[col + 1]!);
  return ` is-over${start ? " is-over-start" : ""}${end ? " is-over-end" : ""}`;
}

/** Lines a cell has room for. The window's own calendar has a height of its own, whatever is in it; in a tag database's page
 * it is what the pane leaves under the grid's top. */
function useLines(grid: RefObject<HTMLDivElement | null>, weeks: number, scoped: boolean): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const el = grid.current;
    const box = scoped ? el?.closest<HTMLElement>("[data-scroll-root]") : el;
    if (!el || !box || typeof ResizeObserver !== "function") return;
    const measure = () => {
      const above = scoped ? el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop + BELOW : 0;
      const head = (el.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0;
      setHeight(box.clientHeight - above - head);
    };
    measure();
    const watch = new ResizeObserver(atOnce(measure));
    watch.observe(box);
    return () => watch.disconnect();
  }, [grid, scoped]);
  // Nothing is laid out yet (or ever, in a test).
  if (height <= 0) return MONTH_LINES;
  return Math.max(scoped ? MONTH_LINES : 2, Math.min(MAX_LINES, Math.floor((height / weeks - CELL_CHROME) / LINE)));
}

export function MonthGrid({ days, month, ...rest }: GridProps & { month: string }) {
  const weekStart = usePrefs((s) => s.weekStart);
  const names = useMemo(() => weekdayNames(weekStart), [weekStart]);
  const long = useMemo(() => weekdayNames(weekStart, "long"), [weekStart]);
  const grid = useRef<HTMLDivElement>(null);
  const lines = useLines(grid, days.length, rest.scopeTag !== null);
  return (
    <div ref={grid} role="grid" aria-label="Month" className="kasten-cal-month" style={{ "--weeks": days.length } as CSSProperties}>
      <div role="row" className="kasten-cal-weekdays">
        {names.map((name, i) => (
          <span key={i} role="columnheader" aria-label={long[i]}>
            {name}
          </span>
        ))}
      </div>
      {days.map((week, row) => (
        <MonthRow key={week[0]} week={week} up={row >= days.length / 2} lines={lines} month={month} {...rest} current={week.includes(rest.current) ? rest.current : ""} />
      ))}
    </div>
  );
}

type RowProps = Omit<GridProps, "days"> & { week: string[]; up: boolean; lines: number; month: string };

/** One week: its bars in lanes, over cells that leave them room. */
const MonthRow = memo(function MonthRow({ week, up, lines, month, today, items, tasks, ghosts, ranges, journals, mentions, made, events, colors, lit, adding, expanded, dragging, pinned, scopeTag, current }: RowProps) {
  const layout = useMemo(() => weekBars(ranges, week, pinned), [ranges, week, pinned]);
  // Each day's own entries, as a key that only changes when a count does.
  const counts = week.map((day) => [items, tasks, ghosts, mentions, made, events].reduce((n, by) => n + (by.get(day)?.length ?? 0), 0)).join();
  const fitted = useMemo(() => fitBars(layout, lines, counts.split(",").map(Number)), [layout, lines, counts]);
  const bars = useMemo(() => layout.bars.filter((bar) => bar.lane < fitted.shown), [layout, fitted.shown]);
  return (
    <div role="row" className="kasten-cal-row">
      {week.map((day, col) => (
        <MonthCell
          key={day}
          day={day}
          up={up}
          col={col}
          lines={lines}
          lanes={fitted.days[col]!.lanes}
          hidden={fitted.days[col]!.hidden}
          spans={barsOver(layout, col).length}
          other={day.slice(0, 7) !== month}
          today={day === today}
          items={items.get(day)}
          tasks={tasks.get(day)}
          ghosts={ghosts.get(day)}
          mentions={mentions.get(day)}
          made={made.get(day)}
          events={events.get(day)}
          ranges={expanded === day ? barsOver(layout, col).map((bar) => bar.range) : undefined}
          journal={journals.get(day)}
          colors={colors}
          over={litClass(lit, week, col)}
          adding={adding?.day === day ? adding.kind : null}
          expanded={expanded === day}
          dragging={dragging}
          pinned={pinned}
          scopeTag={scopeTag}
          current={current === day}
        />
      ))}
      <BarLayer bars={bars} week={week} colors={colors} dragging={dragging} />
    </div>
  );
});

export interface CellProps {
  day: string;
  today: boolean;
  items: readonly DateItem[] | undefined;
  tasks: readonly TaskRow[] | undefined;
  ghosts: readonly TaskRow[] | undefined;
  mentions: readonly DayMention[] | undefined;
  made: readonly NoteMeta[] | undefined;
  events: readonly EventPart[] | undefined;
  journal: NoteMeta | undefined;
  colors: ReadonlyMap<string, string>;
  /** Its classes while a drop would cover it (`litClass`); empty otherwise. */
  over: string;
  /** What its quick-add field adds, while one is open on it. */
  adding: AddKind | null;
  dragging: string | null;
  pinned: string | null;
  scopeTag: string | null;
  /** The keys are on this day. */
  current: boolean;
  /** How many ranges run over it. */
  spans: number;
}

type MonthCellProps = CellProps & {
  up: boolean;
  col: number;
  lines: number;
  /** Lines the bars over the day take, and its bars that did not fit. */
  lanes: number;
  hidden: number;
  /** Every range over the day, for its popover (only while it is open). */
  ranges: readonly DateRange[] | undefined;
  other: boolean;
  expanded: boolean;
};

const MonthCell = memo(function MonthCell({ day, up, col, lines, lanes, hidden, spans, ranges, other, today, items, tasks, ghosts, mentions, made, events, journal, colors, over, adding, expanded, dragging, pinned, scopeTag, current }: MonthCellProps) {
  const actions = useCalendarActions();
  const entries = useMemo(() => dayEntries(items, tasks, mentions, made, events, ghosts), [items, tasks, mentions, made, events, ghosts]);
  const words = useMemo(() => dayWords(day, today, countDay(entries, spans, journal !== undefined)), [day, today, entries, spans, journal]);
  // The lanes take their lines first, and the quick-add field one more. A chip moved by keyboard stays in sight.
  const { shown, more } = fit(entries, lines - lanes - (adding ? 1 : 0), pinned === null ? undefined : (entry: Entry) => entryKey(entry) === pinned, hidden);
  return (
    <div
      role="gridcell"
      aria-label={words}
      tabIndex={current ? 0 : -1}
      data-day={day}
      className={`kasten-cal-cell${other ? " is-other" : ""}${today ? " is-today" : ""}${scopeTag ? "" : " is-pickable"}${over}`}
      onDragEnter={(event) => actions.dragOver(day, event)}
      onDragOver={(event) => actions.dragOver(day, event)}
      onDragLeave={(event) => actions.dragLeave(day, event)}
      onDrop={(event) => actions.drop(day, event)}
      onClick={onDayClick(actions, day, scopeTag)}
      onDoubleClick={(event) => scopeTag && event.target === event.currentTarget && actions.addOn(day)}
    >
      <div className="kasten-cal-cell-head">
        <DayNumber day={day} today={today} label={dayNumber(day)} className="kasten-cal-daynum" />
        <span className="flex-1" />
        <AddMenu day={day} scopeTag={scopeTag} />
        {journal && <JournalLink day={day} journal={journal} />}
      </div>
      {lanes > 0 && <div className="kasten-cal-lanes" style={{ "--lanes": lanes } as CSSProperties} aria-hidden="true" />}
      {adding && <QuickAdd day={day} kind={adding} scopeTag={scopeTag} />}
      {shown.map((entry) => (
        <EntryChip key={entryKey(entry)} entry={entry} colors={colors} dragging={dragging} day={day} />
      ))}
      {more > 0 && (
        <button type="button" tabIndex={-1} className="kasten-cal-more" aria-label={`${more} more on ${fullDay(day)}`} onClick={() => actions.expand(day)}>
          {more} more
        </button>
      )}
      {expanded && (
        <DayPopover
          day={day}
          today={today}
          entries={ranges?.length ? [...ranges.map((range): Entry => ({ kind: "range", range })), ...entries] : entries}
          colors={colors}
          dragging={dragging}
          pinned={pinned}
          scopeTag={scopeTag}
          up={up}
          end={col >= 5}
        />
      )}
    </div>
  );
});
