// What is ahead, twice on Home: one thin line of figures at the top, each a
// button to its view and none that would say nothing, and the next dates as a
// short list. They read the same to-dos and calendars.

import { Fragment, useMemo } from "react";

import { addDays, longDay, soonDay } from "../../lib/dates";
import { useToday } from "../../lib/use-today";
import { Icon } from "../../ui/Icon";
import { canSubscribe } from "../calendar/external/api";
import { partsByDay } from "../calendar/external/external";
import { useExternalEvents, useFeeds } from "../calendar/external/store";
import { DashCard, DashEmpty } from "../dashboard/DashCard";
import { SeeAll } from "../dashboard/Minis";
import { useTaskList } from "../dashboard/task-rows";
import { queueOf } from "../inbox/queue";
import { swatch } from "../panel/properties/schemas";
import { howFrom, howFromView, useWorkspace } from "../workspace/store";
import { dueCounts, nextDates, type NextDate } from "./next-dates";
import { roveKeys } from "./roving";

/** How far ahead calendars are asked for. */
const DAYS = 30;
/** Dates listed before "N more". */
const SHOWN = 5;

const go = (view: "tasks" | "inbox" | "calendar") => (event: Parameters<typeof howFrom>[0]) => useWorkspace.getState().go({ view }, howFrom(event));

/** The dates after today; null until the to-dos are read. */
function useNextDates(): { dates: NextDate[] | null; today: string } {
  const today = useToday();
  const rows = useTaskList();
  const [first, last] = [addDays(today, 1), addDays(today, DAYS)];
  const events = useExternalEvents(first, last, canSubscribe());
  const dates = useMemo(() => rows && nextDates(rows, partsByDay(events, first, last), today), [rows, events, first, last, today]);
  return { dates, today };
}

export function Figures() {
  const { dates, today } = useNextDates();
  const rows = useTaskList();
  const notes = useWorkspace((s) => s.notes);
  const inbox = useMemo(() => queueOf(notes, today).length, [notes, today]);
  // The line keeps its room until it can say something.
  if (rows === null || dates === null) return <div className="kasten-figures" />;
  const { due, overdue } = dueCounts(rows, notes, today);
  const next = dates[0];
  const figures = [
    due > 0 && (
      <button key="due" type="button" onClick={go("tasks")}>
        <b>{due}</b> due today
      </button>
    ),
    overdue > 0 && (
      <button key="overdue" type="button" className="is-late" onClick={go("tasks")}>
        <b>{overdue}</b> overdue
      </button>
    ),
    inbox > 0 && (
      <button key="inbox" type="button" onClick={go("inbox")}>
        <b>{inbox}</b> in the Inbox
      </button>
    ),
    next && (
      <button key="next" type="button" className="is-next" title={`${next.title}, ${longDay(next.day)}`} onClick={go("calendar")}>
        <b>{soonDay(next.day, today)}</b> {next.title}
      </button>
    ),
  ].filter(Boolean);
  return (
    <div className="kasten-figures" role="group" aria-label="At a glance">
      {figures.length === 0 && <p>Nothing is due, and the Inbox is empty.</p>}
      {figures.map((figure, i) => (
        <Fragment key={i}>
          {i > 0 && <i aria-hidden="true" />}
          {figure}
        </Fragment>
      ))}
    </div>
  );
}

export function Dates() {
  const { dates, today } = useNextDates();
  const calendars = useFeeds((s) => s.list);
  const calendar = () => useWorkspace.getState().go({ view: "calendar" });
  return (
    <DashCard title="Next dates" icon="calendar-check" actions={<SeeAll label="Calendar" run={calendar} />}>
      {dates === null ? (
        <div className="kasten-card-place" />
      ) : dates.length === 0 ? (
        <DashEmpty>Nothing dated in the days ahead.</DashEmpty>
      ) : (
        <div className="kasten-dash-rows" onKeyDown={roveKeys}>
          {dates.slice(0, SHOWN).map((date) => (
            <DateRow key={date.key} date={date} today={today} color={date.of.kind === "event" ? calendars?.find((c) => date.of.kind === "event" && c.id === date.of.part.event.calendar)?.color : undefined} />
          ))}
        </div>
      )}
      {dates !== null && dates.length > SHOWN && (
        <button type="button" className="kasten-dash-more" onClick={calendar}>
          {dates.length - SHOWN} more
        </button>
      )}
    </DashCard>
  );
}

/** A to-do goes to the page it is written in, an event to the calendar. */
function DateRow({ date, today, color }: { date: NextDate; today: string; color: string | undefined }) {
  const { of } = date;
  return (
    <button
      type="button"
      data-rove=""
      className="kasten-dash-row"
      title={[date.title, `${longDay(date.day)}${date.time ? ` ${date.time}` : ""}`, of.kind === "todo" ? of.row.title : ""].filter(Boolean).join(" · ")}
      onClick={(event) => (of.kind === "todo" ? useWorkspace.getState().openPath(of.row.path, howFromView(event)) : go("calendar")(event))}
    >
      <span className="kasten-dash-row-icon" aria-hidden="true">
        {of.kind === "todo" ? <Icon name="circle" className="size-3.5" /> : <span className="kasten-date-dot" style={{ background: swatch(color)?.fg ?? "var(--color-accent)" }} />}
      </span>
      <span className="kasten-dash-row-title">{date.title}</span>
      <span className="kasten-dash-row-detail">
        {soonDay(date.day, today)}
        {date.time && ` ${date.time}`}
      </span>
    </button>
  );
}
