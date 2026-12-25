import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { longDay } from "../../lib/dates";
import { IconButton } from "../../ui/Button";
import { addMonths, movedBy } from "../../ui/DayPicker";
import { monthGrid, monthTitle, weekdayNames } from "../calendar/dates";
import { useEventDrop } from "../calendar/external/use-event-drop";
import type { DayMark } from "./feed";
import { usePrefs } from "../workspace/prefs";

interface MiniCalendarProps {
  today: string;
  /** The day the journal shows. */
  current: string | null;
  marks: Map<string, DayMark>;
  onPick: (day: string) => void;
}

const month = (day: string) => {
  const [y, m] = day.split("-").map(Number);
  return { year: y!, month: m! - 1 };
};

/** A month at a glance: days with a page get a filled dot, days with other
 * notes or things due a faint one; clicking a day jumps to it. It opens on
 * the day the journal shows, and the arrows move from there as in every month
 * a day is picked from. */
export function MiniCalendar({ today, current, marks, onPick }: MiniCalendarProps) {
  // The day the keyboard is on; its month is the one shown.
  const [at, setAt] = useState(current ?? today);
  const shown = month(at);
  const step = (by: number) => setAt((day) => addMonths(day, by));
  const weekStart = usePrefs((s) => s.weekStart);
  const grid = monthGrid(shown.year, shown.month, weekStart);
  const inMonth = (day: string) => month(day).month === shown.month;
  const days = useRef<HTMLDivElement>(null);
  const toFocus = useRef(true);
  useEffect(() => {
    if (!toFocus.current) return;
    toFocus.current = false;
    days.current?.querySelector<HTMLElement>(`[data-day="${at}"]`)?.focus({ preventScroll: true });
  }, [at]);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const next = movedBy(event.key, event.shiftKey, at, weekStart);
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    toFocus.current = true;
    setAt(next);
  };

  return (
    <section aria-label="Month" className="kasten-mini-cal">
      <header className="flex items-center gap-1">
        <h2 className="flex-1 text-13 font-semibold">{monthTitle(shown.year, shown.month)}</h2>
        <IconButton icon="chevron-left" label="Previous month" size="sm" onClick={() => step(-1)} />
        <IconButton icon="circle-dot" label="This month" size="sm" iconClass="size-3" onClick={() => setAt(today)} />
        <IconButton icon="chevron" label="Next month" size="sm" onClick={() => step(1)} />
      </header>
      <div className="mt-2 grid grid-cols-7 text-center text-11 font-medium text-muted">
        {weekdayNames(weekStart, "narrow").map((name, i) => (
          <span key={i}>{name}</span>
        ))}
      </div>
      <div ref={days} className="mt-1 grid grid-cols-7 gap-y-0.5 text-center" onKeyDown={onKeyDown}>
        {grid.flat().map((day) => (
          <MiniDay key={day} day={day} mark={marks.get(day)} today={day === today} current={day === current} at={day === at} other={!inMonth(day)} onPick={onPick} />
        ))}
      </div>
    </section>
  );
}

interface MiniDayProps {
  day: string;
  mark: DayMark | undefined;
  today: boolean;
  current: boolean;
  /** The keyboard is on it: the one Tab stop of the month. */
  at: boolean;
  other: boolean;
  onPick: (day: string) => void;
}

function MiniDay({ day, mark, today, current, at, other, onPick }: MiniDayProps) {
  const label = [longDay(day), mark?.journal && "journal page", mark?.activity && `${mark.activity} ${mark.activity === 1 ? "note" : "notes"}`, mark?.due && `${mark.due} due`, mark?.ongoing && `${mark.ongoing} ongoing`].filter(Boolean).join(", ");
  // An event of a subscribed calendar dropped on the day makes a note for it.
  const drop = useEventDrop(day);
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={today ? "date" : undefined}
      data-day={day}
      tabIndex={at ? 0 : -1}
      onClick={() => onPick(day)}
      className={`kasten-mini-day${other ? " is-other" : ""}${today ? " is-today" : ""}${current ? " is-current" : ""}${drop.over ? " is-event-over" : ""}`}
      {...drop.props}
    >
      {Number(day.slice(8))}
      <span className={`kasten-mini-dot${mark?.journal ? " is-journal" : mark && (mark.activity || mark.due || mark.ongoing) ? " is-activity" : ""}`} aria-hidden="true" />
    </button>
  );
}
