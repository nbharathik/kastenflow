// A month to pick a day from. The arrows move by a day and a week, Page Up and
// Page Down by a month (with Shift a year), Home and End to the ends of the
// week; Enter or Space picks. It brings no size or place of its own.

import "./kit.css";
import "./dates.css";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

import { usePrefs } from "../features/workspace/prefs";
import { addDays, dateOf, daysInMonth, isDay, longDay } from "../lib/dates";
import { monthGrid, monthTitle, weekdayNames, weekOf } from "../lib/month";
import { useToday } from "../lib/use-today";
import { IconButton } from "./Button";
import { Said } from "./Said";

interface DayPickerProps {
  /** The day that is picked, `YYYY-MM-DD`, or null. */
  value: string | null;
  onPick(day: string): void;
  /** What it picks, for screen readers: "Due". */
  label: string;
  /** Whether a day can be picked; all can by default. */
  allowed?: (day: string) => boolean;
  /** The keyboard goes to the day at once. */
  autoFocus?: boolean;
  /** The arrows are taken over by a field: the days are left out of the Tab order. */
  passive?: boolean;
}

/** `day` moved by `months`, on the month's last day when that one is shorter. */
export function addMonths(day: string, months: number): string {
  const date = dateOf(day);
  const count = date.getFullYear() * 12 + date.getMonth() + months;
  const [year, month] = [Math.floor(count / 12), (((count % 12) + 12) % 12) + 1];
  const pad = (n: number, size = 2) => String(n).padStart(size, "0");
  return `${pad(year, 4)}-${pad(month)}-${pad(Math.min(date.getDate(), daysInMonth(year, month)))}`;
}

/** Where a key moves the day at hand; null for a key that moves nothing. */
export function movedBy(key: string, shift: boolean, day: string, weekStart: number): string | null {
  switch (key) {
    case "ArrowLeft":
      return addDays(day, -1);
    case "ArrowRight":
      return addDays(day, 1);
    case "ArrowUp":
      return addDays(day, -7);
    case "ArrowDown":
      return addDays(day, 7);
    case "PageUp":
      return addMonths(day, shift ? -12 : -1);
    case "PageDown":
      return addMonths(day, shift ? 12 : 1);
    case "Home":
      return weekOf(day, weekStart)[0]!;
    case "End":
      return weekOf(day, weekStart)[6]!;
    default:
      return null;
  }
}

export function DayPicker({ value, onPick, label, allowed, autoFocus = false, passive = false }: DayPickerProps) {
  const today = useToday();
  const weekStart = usePrefs((s) => s.weekStart);
  const id = useId();
  const grid = useRef<HTMLDivElement>(null);
  const picked = value && isDay(value) ? value : null;
  // The day the keyboard is on; its month is the one shown.
  const [at, setAt] = useState(picked ?? today);
  const [follows, setFollows] = useState(picked);
  if (follows !== picked) {
    setFollows(picked);
    if (picked) setAt(picked);
  }
  // The keyboard goes with the day, once it is in the grid.
  const toFocus = useRef(autoFocus);
  useEffect(() => {
    if (!toFocus.current) return;
    toFocus.current = false;
    grid.current?.querySelector<HTMLElement>(`[data-day="${at}"]`)?.focus({ preventScroll: true });
  }, [at]);

  const month = dateOf(at);
  const step = (months: number) => setAt(addMonths(at, months));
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
    <div className="ui-days" role="group" aria-label={label}>
      <div className="ui-days-head">
        <Said about="month" id={id} className="ui-days-month">
          {monthTitle(month.getFullYear(), month.getMonth())}
        </Said>
        <IconButton icon="chevron-left" label="Previous month" size="sm" onClick={() => step(-1)} />
        <IconButton icon="chevron" label="Next month" size="sm" onClick={() => step(1)} />
      </div>
      <div ref={grid} role="grid" aria-labelledby={id} onKeyDown={onKeyDown}>
        <div role="row" className="ui-days-row ui-days-names">
          {weekdayNames(weekStart, "narrow").map((name, i) => (
            <span key={i} role="columnheader" aria-label={weekdayNames(weekStart, "long")[i]}>
              {name}
            </span>
          ))}
        </div>
        {monthGrid(month.getFullYear(), month.getMonth(), weekStart).map((week) => (
          <div key={week[0]} role="row" className="ui-days-row">
            {week.map((day) => (
              <div key={day} role="gridcell" aria-selected={day === picked}>
                <button
                  type="button"
                  data-day={day}
                  aria-label={longDay(day)}
                  aria-current={day === today ? "date" : undefined}
                  tabIndex={!passive && day === at ? 0 : -1}
                  disabled={allowed ? !allowed(day) : undefined}
                  className={`ui-day${day.slice(0, 7) === at.slice(0, 7) ? "" : " is-other"}${day === today ? " is-today" : ""}${day === picked ? " is-picked" : ""}`}
                  onClick={() => onPick(day)}
                >
                  {Number(day.slice(8))}
                </button>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
