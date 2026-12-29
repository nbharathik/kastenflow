import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";

import { useNews } from "../../lib/use-kept";
import { dayLine } from "../../lib/day-line";
import { dayFrom } from "../../lib/dates";
import type { NoteMeta } from "../../lib/vault/types";
import { IconButton } from "../../ui/Button";
import { focusMovedOn, placeOf, returnTo } from "../../ui/place";
import { SideEdge } from "../../ui/SideEdge";
import { useEventDrop } from "../calendar/external/use-event-drop";
import { useTaskList, type ListedTask } from "../dashboard/task-rows";
import { Popup } from "../pages/page/Popup";
import { howFrom, useWorkspace, type OpenHow } from "../workspace/store";
import { usePlaceState } from "../workspace/place-state";
import { daysBack, relativeDay, written, type DayMark } from "./feed";
import { MiniCalendar } from "./MiniCalendar";

/** Days drawn at first and added as the list scrolls. */
const STEP = 30;

interface DayListProps {
  /** The folder of the project whose journal it is; none for the vault's own. */
  project?: string | null;
  today: string;
  /** The day open beside the list. */
  current: string;
  /** Journal pages by day. */
  pages: ReadonlyMap<string, NoteMeta>;
  marks: Map<string, DayMark>;
  onPick: (day: string, how?: OpenHow) => void;
  /** Given where the list lies over the page: it takes the keys as it opens, and Escape closes it. */
  onClose?: () => void;
}

const date = (day: string, options: Intl.DateTimeFormatOptions) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!).toLocaleDateString(undefined, options);
};

/** Beside the journal's page: today, yesterday and every day with something in
 * it, newest first, to scroll through and pick (the month has the others). A
 * day with writing shows its first lines; a day without is its date alone (a screen reader hears that it is empty). Planned days come first. */
export function DayList({ project = null, today, current, pages, marks, onPick, onClose }: DayListProps) {
  const notes = useWorkspace((s) => s.notes);
  const [limit, setLimit] = usePlaceState("days limit", STEP);
  const [calendar, setCalendar] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const more = useRef<HTMLDivElement>(null);
  const days = useMemo(() => daysBack(notes, today, current, project), [notes, today, current, project]);
  const upcoming = useMemo(() => [...pages.keys()].filter((d) => d > today && (d === current || written(pages.get(d)!))).sort(), [pages, today, current]);
  const shown = days.slice(0, Math.max(limit, days.indexOf(current) + 5));
  const yesterday = dayFrom(-1);
  const tomorrow = dayFrom(1);

  useEffect(() => {
    const sentinel = more.current;
    if (!sentinel || typeof IntersectionObserver === "undefined" || shown.length >= days.length) return;
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setLimit((n) => n + STEP), { rootMargin: "400px 0px" });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [shown.length, days.length]);

  const over = onClose !== undefined;
  const list = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!over) return;
    const el = list.current;
    const from = placeOf(document.activeElement);
    el?.querySelector<HTMLElement>("[aria-current]")?.focus();
    // Back to the button it came from, unless the focus went on by itself.
    return () => {
      if (!focusMovedOn(el)) returnTo(from);
    };
  }, [over]);

  // The open day stays in sight when it changes from elsewhere.
  const rows = useRef<HTMLDivElement>(null);
  const news = useNews();
  const first = useRef(true);
  useEffect(() => {
    // Not when Back or its tab shows the list again: it is scrolled to where it was left.
    const back = first.current && (rows.current?.scrollTop ?? 0) > 0;
    first.current = false;
    if (!news(current) || back) return;
    rows.current?.querySelector(`[data-day="${current}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [current]);

  const listed = useTaskList();
  const todos = useMemo(() => {
    const folder = project === null ? "journal/" : `projects/${project}/journal/`;
    const by = new Map<string, ListedTask[]>();
    for (const task of listed ?? []) if (task.path.startsWith(folder)) by.set(task.path, [...(by.get(task.path) ?? []), task]);
    return by;
  }, [listed, project]);

  const row = (day: string, index: number, list: readonly string[]) => {
    const month = day.slice(0, 7);
    const newMonth = index > 0 && list[index - 1]!.slice(0, 7) !== month;
    return (
      <div key={day} role="listitem">
        {newMonth && <p className="kasten-journal-month">{date(day, { month: "long", year: "numeric" })}</p>}
        <DayRow day={day} note={pages.get(day)} todos={todos.get(pages.get(day)?.path ?? "") ?? NONE} current={day === current} relative={relativeDay(day, today, yesterday, tomorrow)} onPick={onPick} />
      </div>
    );
  };

  return (
    <aside
      ref={list}
      className={`kasten-journal-days${over ? " is-over" : ""}`}
      aria-label="Days"
      onKeyDown={(event) => {
        if (!onClose || event.key !== "Escape" || event.defaultPrevented || calendar) return;
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <header className="kasten-journal-days-head">
        <h2>Days</h2>
        <IconButton ref={button} icon="calendar-days" label="Go to a day" size="sm" active={calendar} onClick={() => setCalendar((open) => !open)} />
        {calendar && (
          <Popup label="Go to a day" anchor={button} onClose={() => setCalendar(false)} className="kasten-journal-cal">
            <MiniCalendar
              today={today}
              current={current}
              marks={marks}
              onPick={(day) => {
                setCalendar(false);
                onPick(day);
              }}
            />
          </Popup>
        )}
      </header>
      <div ref={rows} className="kasten-journal-days-list" role="list" data-keep-scroll="days">
        {upcoming.length > 0 && <p className="kasten-journal-month">Planned ahead</p>}
        {upcoming.map((day, i, list) => row(day, i, list))}
        {upcoming.length > 0 && <p className="kasten-journal-month">Today and before</p>}
        {shown.map((day, i, list) => row(day, i, list))}
        <div ref={more} className="kasten-journal-end">
          {shown.length === days.length && pages.has(days.at(-1)!) && <span>The first day of this journal</span>}
        </div>
      </div>
      {!over && <SideEdge of="days" label="Resize the list of days" edge="left" min={220} max={560} rest={400} />}
    </aside>
  );
}

const NONE: readonly ListedTask[] = [];

interface DayRowProps {
  day: string;
  note: NoteMeta | undefined;
  /** The to-dos of its page, in its order. */
  todos: readonly ListedTask[];
  current: boolean;
  relative: string | null;
  onPick: (day: string, how?: OpenHow) => void;
}

function DayRow({ day, note, todos, current, relative, onPick }: DayRowProps) {
  const text = note && dayLine(note.excerpt, todos);
  // An event of a subscribed calendar dropped on the day makes a note for it.
  const drop = useEventDrop(day);
  return (
    <button
      type="button"
      data-day={day}
      aria-current={current ? "date" : undefined}
      className={`kasten-journal-row${text ? "" : " is-empty"}${current ? " is-current" : ""}${drop.over ? " is-event-over" : ""}`}
      onClick={(e: MouseEvent) => onPick(day, howFrom(e))}
      {...drop.props}
    >
      <span className="kasten-journal-row-date">
        <span className="kasten-journal-row-day">{relative ?? date(day, { weekday: "short" })}</span>
        <span>{date(day, { day: "numeric", month: "short" })}</span>
      </span>
      {text ? <span className="kasten-journal-row-text">{text}</span> : <span className="sr-only">{note && written(note) ? "No words" : "Nothing written"}</span>}
    </button>
  );
}
