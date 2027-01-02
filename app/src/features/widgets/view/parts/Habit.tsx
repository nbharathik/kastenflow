import "./live.css";

import { memo, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from "react";

import { atOnce } from "../../../../lib/at-once";
import { dateOf } from "../../../../lib/dates";
import { useToday } from "../../../../lib/use-today";
import { usePrefs } from "../../../workspace/prefs";
import { useWanted } from "../../data/wanted";
import { daysLine, daysOf, num, one } from "../../model/table";
import { useWidget, type PartProps } from "../host";
import { habitWords, lastDays, weeksTo } from "./habit-days";
import { Title } from "./Title";

/** A square and the gap to the next, in pixels (live.css). */
const CELL = 15;
/** Narrower than this, one row of the last days says more than a sliver of weeks. */
const NARROW = 120;

const DAY = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" });

/** The width of an element as it changes; null until it is known, and in a test. */
function useWidth(ref: RefObject<HTMLElement | null>): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    if (el.clientWidth > 0) setWidth(el.clientWidth);
    const watch = new ResizeObserver(atOnce(([entry]) => entry && entry.contentRect.width > 0 && setWidth(Math.floor(entry.contentRect.width))));
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref]);
  return width;
}

/** Days as squares to tick: a column for each week, or one row where there is little room. */
export const HabitPart = memo(function HabitPart({ part }: PartProps) {
  const { host } = useWidget();
  const box = useRef<HTMLDivElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const today = useToday();
  const weekStart = usePrefs((s) => s.weekStart);
  const line = useWanted(one(part, "done") ?? "", (done) => host.change(part.path, { done: done || null }));
  const done = useMemo(() => new Set(daysOf(line.value)), [line.value]);

  const fit = width === null ? Infinity : Math.max(1, Math.floor((width + 3) / CELL));
  const row = width !== null && width < NARROW;
  const days = useMemo(() => (row ? lastDays(today, fit) : weeksTo(today, Math.min(fit, Math.round(num(part, "weeks") ?? 5)), weekStart)), [row, today, fit, part, weekStart]);
  const [picked, setPicked] = useState<string | null>(null);
  const current = picked !== null && days.includes(picked) ? picked : today;

  const toggle = (day: string) => {
    if (!host.editable || day > today) return;
    const next = new Set(daysOf(line.now()));
    if (!next.delete(day)) next.add(day);
    line.set(daysLine([...next]));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const at = days.indexOf(current);
    const [over, down] = row ? [1, 0] : [7, 1];
    const last = days.indexOf(today);
    const to = { ArrowRight: at + over, ArrowLeft: at - over, ArrowDown: at + down, ArrowUp: at - down, Home: 0, End: last }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    if (to < 0 || to > last) return;
    grid.current?.querySelector<HTMLElement>(`[data-day="${days[to]}"]`)?.focus();
  };

  return (
    <div ref={box} className="kasten-w-habit">
      <Title text={part.title} />
      <div ref={grid} role="group" aria-label={part.title || "Habit"} className="kasten-w-habit-days" data-row={row || undefined} onKeyDown={onKeyDown}>
        {days.map((day) =>
          day > today ? (
            <span key={day} className="kasten-w-day is-ahead" aria-hidden="true" />
          ) : (
            <button
              key={day}
              type="button"
              data-day={day}
              className="kasten-w-day"
              data-done={done.has(day) || undefined}
              aria-current={day === today ? "date" : undefined}
              aria-disabled={!host.editable || undefined}
              tabIndex={day === current ? 0 : -1}
              aria-label={`${DAY.format(dateOf(day))}, ${done.has(day) ? "done" : "not done"}`}
              title={DAY.format(dateOf(day))}
              onFocus={() => setPicked(day)}
              onClick={() => toggle(day)}
            />
          ),
        )}
      </div>
      <div className="kasten-w-fact">{habitWords(done, today, weekStart, num(part, "goal"))}</div>
    </div>
  );
});
