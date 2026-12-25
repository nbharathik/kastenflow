// The agenda: the month as a list of its days, like a diary's pages. A day
// with something on it shows its journal, the ranges that start on it (or
// start earlier and run into the month) and everything else; an empty day
// is one slim line, still a place to click, drop on or add to. This month
// starts at today, with the days before it a click away.

import { memo, useMemo, useState } from "react";

import { Icon } from "../../ui/Icon";
import { useCalendarActions } from "./actions";
import { AddMenu, DayLines, DayNumber, JournalChip, QuickAdd, weekdayOf } from "./DayParts";
import { dayWords, isWeekend } from "./grid-keys";
import { countDay, dayEntries, type Entry } from "./layout";
import { onDayClick, type CellProps, type GridProps } from "./MonthGrid";
import type { DateRange } from "./ranges";

const NO_RANGES: DateRange[] = [];

export function AgendaList({ days, today, items, tasks, ghosts, ranges, journals, mentions, made, events, colors, lit, adding, dragging, pinned, scopeTag, current }: GridProps) {
  const month = useMemo(() => days[0] ?? [], [days]);
  const [earlier, setEarlier] = useState(false);
  // The keys can go back past today; its days show then.
  const cut = earlier || current < today ? 0 : Math.max(0, month.indexOf(today));
  const shown = cut ? month.slice(cut) : month;
  // Each range once, on its first day in the month.
  const starts = useMemo(() => {
    const out = new Map<string, DateRange[]>();
    const first = month[0] ?? "";
    for (const range of ranges) {
      const day = range.start < first ? first : range.start;
      out.set(day, [...(out.get(day) ?? []), range]);
    }
    return out;
  }, [ranges, month]);

  return (
    <section className="kasten-cal-agenda" aria-label="Agenda">
      {cut > 0 && (
        <button type="button" className="kasten-cal-agenda-earlier" onClick={() => setEarlier(true)}>
          <Icon name="chevron-up" className="size-3.5" />
          {cut === 1 ? "Show the day before today" : `Show the ${cut} days before today`}
        </button>
      )}
      <div role="grid" aria-label="Days">
        {shown.map((day) => (
          <AgendaDay
            key={day}
            day={day}
            today={day === today}
            items={items.get(day)}
            tasks={tasks.get(day)}
            mentions={mentions.get(day)}
            made={made.get(day)}
            events={events.get(day)}
            ranges={starts.get(day) ?? NO_RANGES}
            journal={journals.get(day)}
            colors={colors}
            over={lit !== null && lit.start <= day && day <= lit.end}
            adding={adding?.day === day ? adding.kind : null}
            dragging={dragging}
            pinned={pinned}
            scopeTag={scopeTag}
            current={current === day}
            ghosts={ghosts.get(day)}
          />
        ))}
      </div>
    </section>
  );
}

type DayProps = Omit<CellProps, "over" | "spans"> & { ranges: readonly DateRange[]; over: boolean };

const AgendaDay = memo(function AgendaDay({ day, today, items, tasks, ghosts, mentions, made, events, ranges, journal, colors, over, adding, dragging, pinned, scopeTag, current }: DayProps) {
  const actions = useCalendarActions();
  const entries = useMemo<Entry[]>(() => [...ranges.map((range): Entry => ({ kind: "range", range })), ...dayEntries(items, tasks, mentions, made, events, ghosts)], [ranges, items, tasks, mentions, made, events, ghosts]);
  const words = useMemo(() => dayWords(day, today, countDay(entries, ranges.length, journal !== undefined)), [day, today, entries, ranges, journal]);
  const empty = entries.length === 0 && !journal && !adding;
  return (
    <div role="row" className="kasten-cal-agenda-row">
      <div
        role="gridcell"
        aria-label={words}
        tabIndex={current ? 0 : -1}
        data-day={day}
        className={`kasten-cal-agenda-day${today ? " is-today" : ""}${empty ? " is-empty" : ""}${isWeekend(day) ? " is-weekend" : ""}${scopeTag ? "" : " is-pickable"}${over ? " is-over" : ""}`}
        onDragEnter={(event) => actions.dragOver(day, event)}
        onDragOver={(event) => actions.dragOver(day, event)}
        onDragLeave={(event) => actions.dragLeave(day, event)}
        onDrop={(event) => actions.drop(day, event)}
        onClick={onDayClick(actions, day, scopeTag)}
      >
        <div className="kasten-cal-agenda-date">
          <span className="kasten-cal-agenda-weekday">{weekdayOf(day)}</span>
          <DayNumber day={day} today={today} label={String(Number(day.slice(8)))} className="kasten-cal-agenda-num" />
        </div>
        <div className="kasten-cal-agenda-body">
          {journal && <JournalChip day={day} journal={journal} large />}
          <DayLines day={day} entries={entries} colors={colors} dragging={dragging} pinned={pinned} large />
          {adding && <QuickAdd day={day} kind={adding} scopeTag={scopeTag} />}
        </div>
        <AddMenu day={day} scopeTag={scopeTag} className="kasten-cal-add kasten-cal-agenda-add" />
      </div>
    </div>
  );
});
