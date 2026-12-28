// Home's "Today", for the whole day on a small card. All-day events are a row
// of chips. "Meetings" are the timed events: the ones that are over fold into
// "3 earlier", the one on now or next is marked, a thin line is the present.
// "Due today" is the to-dos with that day. Each group shows a few and opens
// the rest in place; "Calendar" is the link to the whole thing. A click on an
// event shows its details; events are read-only. A quiet day says so in one
// line, and a calendar that could not be read says that instead.

import "../calendar/external/external.css";
import "../tasks/tasks.css";

import { useCallback, useMemo, useState } from "react";

import { Tick } from "../../ui/Tick";
import { addDays } from "../../lib/dates";
import { minutesSinceMidnight, useClock, useToday } from "../../lib/use-today";
import { DashCard, DashEmpty } from "../dashboard/DashCard";
import { SeeAll } from "../dashboard/Minis";
import { listedDone, rowKeys, useTaskList, type ListedTask } from "../dashboard/task-rows";
import { TodoRow } from "../dashboard/TodoList";
import { canSubscribe } from "../calendar/external/api";
import { partsByDay } from "../calendar/external/external";
import { useExternalFeed, useFeeds } from "../calendar/external/store";
import { Icon } from "../../ui/Icon";
import { setDay, tick } from "../tasks/act";
import { AddTask } from "../tasks/AddTask";
import { entriesOf, type TaskEntry } from "../tasks/entries";
import { howFrom, useWorkspace } from "../workspace/store";
import { usePlaceState } from "../workspace/place-state";
import { Fold, FoldToggle } from "./Fold";
import { roveKeys } from "./roving";
import { AllDayChip, EventRow } from "./ScheduleRows";
import { buildToday, couldDo, EVENING, GROUP_LIMIT, inWords, lateBefore, namesOf, pagesOn, dueOn, type Meeting } from "./today-model";

export { dueOn } from "./today-model";

const NO_ROWS: readonly ListedTask[] = [];

export function Schedule() {
  const today = useToday();
  const now = useClock(minutesSinceMidnight);
  const { events, failed, retry } = useExternalFeed(today, today, canSubscribe());
  const calendars = useFeeds((s) => s.list);
  const parts = useMemo(() => partsByDay(events, today, today).get(today) ?? [], [events, today]);
  const all = useTaskList();
  const tomorrow = addDays(today, 1);
  // Only what has a day up to tomorrow is looked at again: a vault may hold tens of thousands of to-dos.
  const rows = useMemo(() => all && all.filter((row) => row.due !== null && row.due <= tomorrow && !listedDone(row)), [all, tomorrow]);
  const day = useMemo(() => buildToday(parts, rows, today, now), [parts, rows, today, now]);
  const notes = useWorkspace((s) => s.notes);
  const entries = useMemo(() => entriesOf(rows ?? [], notes), [rows, notes]);
  const before = useMemo(() => lateBefore(entries, today), [entries, today]);
  const pages = useMemo(() => pagesOn(entries, today), [entries, today]);
  const evening = now >= EVENING;
  const next = useMemo(() => (evening ? dueOn(rows, tomorrow).slice(0, 3) : []), [evening, rows, tomorrow]);
  const [earlierOpen, setEarlierOpen] = usePlaceState("earlier", false);
  const [meetingsOpen, setMeetingsOpen] = usePlaceState("meetings", false);
  const [dueOpen, setDueOpen] = usePlaceState("due", false);
  const calendar = () => useWorkspace.getState().go({ view: "calendar" });

  const meetingRows = (list: readonly Meeting[], past = false) =>
    list.map((m) => {
      const here = m.start <= now && m.end > now && m.end !== m.start;
      const caption = here ? "Now" : day.next?.meeting === m ? `Next up, ${inWords(day.next.minutes)}` : null;
      return <EventRow key={m.part.key} meeting={m} past={past} caption={caption} />;
    });
  const todoRow = (t: (typeof day.due)[number]) => <TodoRow key={keys.get(t.row)} row={t.row} today={today} showPage where="project" timed />;

  const upcomingNow = day.upcoming.slice(0, GROUP_LIMIT);
  const upcomingRest = day.upcoming.slice(GROUP_LIMIT);
  const dueNow = day.due.slice(0, GROUP_LIMIT);
  const dueRest = day.due.slice(GROUP_LIMIT);
  const empty = day.allDay.length + day.earlier.length + day.upcoming.length + day.due.length + pages.length === 0;
  const ideas = useMemo(() => (empty && !evening ? couldDo(all, today) : NO_ROWS), [empty, evening, all, today]);
  const keys = useMemo(() => rowKeys([...(rows ?? []), ...ideas.filter((row) => !rows?.includes(row))]), [rows, ideas]);
  const over = day.allDay.length + day.upcoming.length + day.due.length + pages.length === 0;
  const shown = (calendars ?? []).filter((c) => c.shown);
  // One that could not be read is named: its events may be missing below.
  const unread = failed ? shown : shown.filter((c) => c.error !== null);
  const names = namesOf(unread.map((c) => c.name));
  const again = () => (failed ? retry() : unread.forEach((c) => void useFeeds.getState().refresh(null, c.id)));
  const [adding, setAdding] = useState(0);
  const onHere = useCallback(() => {}, []);

  return (
    <DashCard title="Today" icon="calendar" actions={<SeeAll label="Open calendar" run={calendar} />}>
      {unread.length > 0 && (
        <DashEmpty>
          Couldn't reach {names}.{" "}
          <button type="button" className="kasten-dash-link" onClick={again}>
            Try again
          </button>
        </DashEmpty>
      )}
      {before.length > 0 && (
        <p className="kasten-today-before" data-rove-row="">
          <button type="button" data-rove="" onClick={() => useWorkspace.getState().go({ view: "tasks" })}>
            {before.length} from before
          </button>
          <button type="button" className="kasten-dash-link" onClick={() => void setDay(before, today)}>
            Move to today
          </button>
        </p>
      )}
      {rows === null && empty ? (
        <div className="kasten-todo-skeleton" aria-hidden="true">
          <span className="kasten-todo-bone" />
          <span className="kasten-todo-bone" />
        </div>
      ) : empty ? (
        unread.length === 0 && (
          <>
            <DashEmpty>{ideas.length > 0 && !evening ? "Nothing on today. You could take up:" : "Nothing on today."}</DashEmpty>
            {!evening && (
              <ul className="kasten-today-list">
                {ideas.map((row) => (
                  <TodoRow key={keys.get(row)} row={row} today={today} showPage where="project" />
                ))}
              </ul>
            )}
          </>
        )
      ) : (
        <div className="kasten-today" onKeyDown={roveKeys}>
          {day.allDay.length > 0 && (
            <ul className="kasten-today-chips" aria-label="All day">
              {day.allDay.map((part) => (
                <AllDayChip key={part.key} part={part} />
              ))}
            </ul>
          )}
          {(day.earlier.length > 0 || day.upcoming.length > 0) && (
            <section className="kasten-today-group" aria-label="Meetings">
              <h4>Meetings</h4>
              {day.earlier.length > 0 && (
                <>
                  <button type="button" data-rove="" className="kasten-today-earlier" aria-expanded={earlierOpen} aria-controls="today-earlier" onClick={() => setEarlierOpen((o) => !o)}>
                    {day.earlier.length} earlier
                  </button>
                  <Fold open={earlierOpen} id="today-earlier">
                    <ul className="kasten-today-list">{meetingRows(day.earlier, true)}</ul>
                  </Fold>
                  {day.upcoming.length > 0 && <div role="separator" aria-label="Now" className="kasten-now-line" />}
                </>
              )}
              <ul className="kasten-today-list">{meetingRows(upcomingNow)}</ul>
              {upcomingRest.length > 0 && (
                <>
                  <Fold open={meetingsOpen} id="today-meetings">
                    <ul className="kasten-today-list">{meetingRows(upcomingRest)}</ul>
                  </Fold>
                  <FoldToggle open={meetingsOpen} label={`+${upcomingRest.length} more`} controls="today-meetings" onToggle={() => setMeetingsOpen((o) => !o)} />
                </>
              )}
            </section>
          )}
          {day.due.length + pages.length > 0 && (
            <section className="kasten-today-group" aria-label="Due today">
              <h4>Due today</h4>
              <ul className="kasten-today-list">
                {dueNow.map(todoRow)}
                {pages.map((entry) => (
                  <TaskPageRow key={entry.id} entry={entry} />
                ))}
              </ul>
              {dueRest.length > 0 && (
                <>
                  <Fold open={dueOpen} id="today-due">
                    <ul className="kasten-today-list">{dueRest.map(todoRow)}</ul>
                  </Fold>
                  <FoldToggle open={dueOpen} label={`+${dueRest.length} more`} controls="today-due" onToggle={() => setDueOpen((o) => !o)} />
                </>
              )}
            </section>
          )}
          {over && unread.length === 0 && <DashEmpty>Nothing more today.</DashEmpty>}
        </div>
      )}
      {adding > 0 ? (
        <AddTask name="Today" to={{ day: today }} today={today} wanted={adding} onHere={onHere} onLeave={() => setAdding(0)} />
      ) : (
        <button type="button" data-rove="" className="kasten-today-add" onClick={() => setAdding(1)}>
          <Icon name="plus" className="size-3.5" />
          Add for today
        </button>
      )}
      {evening && (day.due.length + pages.length > 0 || next.length > 0) && (
        <section className="kasten-today-group" aria-label="Tomorrow">
          <h4 className="kasten-today-tomorrow">
            Tomorrow
            {day.due.length + pages.length > 0 && (
              <button type="button" className="kasten-dash-link" onClick={() => void setDay(entries.filter((e) => !e.done && e.due === today), tomorrow)}>
                Move what is left to tomorrow
              </button>
            )}
          </h4>
          <ul className="kasten-today-list">
            {next.map((row) => (
              <TodoRow key={keys.get(row)} row={row} today={tomorrow} showPage where="project" timed />
            ))}
          </ul>
        </section>
      )}
    </DashCard>
  );
}

/** A page that is a task itself: ticked here as in the Tasks view, a press opens it. */
function TaskPageRow({ entry }: { entry: TaskEntry }) {
  return (
    <li data-rove-row="" className="kasten-todo">
      <Tick data-rove="" checked={false} aria-label={entry.name} onChange={() => void tick([entry])} />
      <button type="button" className="kasten-todo-text" onClick={(event) => useWorkspace.getState().openPath(entry.path, howFrom(event))}>
        {entry.name}
      </button>
    </li>
  );
}
