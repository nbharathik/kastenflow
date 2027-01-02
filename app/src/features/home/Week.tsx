// Home's week: seven days with what was worked on in each, and for the days
// ahead what is planned. A press on a day lists what it was, to open again;
// the arrow at the left goes to the weeks before.

import { useMemo } from "react";

import { addDays, dateOf, daysBetween, isoDay, longDay, startOfWeek } from "../../lib/dates";
import { useToday } from "../../lib/use-today";
import { openMenuHandlers } from "../../shell/open-menu";
import { IconButton } from "../../ui/Button";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { canSubscribe } from "../calendar/external/api";
import { partsByDay } from "../calendar/external/external";
import { useExternalEvents } from "../calendar/external/store";
import { useTaskList } from "../dashboard/task-rows";
import { usePlaceState } from "../workspace/place-state";
import { usePrefs } from "../workspace/prefs";
import { howFrom, useWorkspace } from "../workspace/store";
import { useWorked, workOf } from "../workspace/worked";
import { cardOf, type GoOnSources } from "./go-on/model";
import { Section, SectionAction } from "./Section";
import { useThings } from "./use-things";

/** As far back as days are remembered for what was worked on. */
const MOST_BACK = 8;

const weekday = (day: string, as: "short" | "narrow"): string => dateOf(day).toLocaleDateString(undefined, { weekday: as });
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export function Week() {
  const today = useToday();
  const weekStart = usePrefs((s) => s.weekStart);
  const [back, setBack] = usePlaceState("week back", 0);
  const [picked, setPicked] = usePlaceState<string | null>("week day", null);
  const days = useMemo(() => {
    const first = addDays(isoDay(startOfWeek(dateOf(today), weekStart)), -7 * back);
    return Array.from({ length: 7 }, (_, i) => addDays(first, i));
  }, [today, weekStart, back]);
  const rows = useTaskList();
  const events = useExternalEvents(days[0]!, days[6]!, canSubscribe());
  const list = useWorked((s) => s.list);
  const things = useThings();
  const work = useMemo(() => {
    const from: GoOnSources = { ...things, slideOf: () => null, pageOf: () => null };
    return new Map(days.map((day) => [day, workOf(list, day).flatMap((one) => cardOf(one, from) ?? [])]));
  }, [days, list, things]);
  const planned = useMemo(() => {
    const out = new Map<string, { events: number; todos: number }>(days.map((day) => [day, { events: 0, todos: 0 }]));
    for (const row of rows ?? []) if (!row.done && row.due && out.has(row.due)) out.get(row.due)!.todos++;
    for (const [day, parts] of partsByDay(events, days[0]!, days[6]!)) if (out.has(day)) out.get(day)!.events = parts.length;
    return out;
  }, [rows, events, days]);
  const shown = picked !== null && days.includes(picked) ? picked : null;
  const name = back === 0 ? "This week" : back === 1 ? "Last week" : `${back} weeks ago`;
  const move = (by: number) => {
    setPicked(null);
    setBack((was) => Math.max(0, Math.min(MOST_BACK, was + by)));
  };
  return (
    <Section name={name} action={<SectionAction onClick={(event) => useWorkspace.getState().go({ view: "calendar" }, howFrom(event))}>Calendar</SectionAction>}>
      <div role="group" aria-label={name} className="kasten-week" data-rove-across="">
        <IconButton icon="chevron-left" size="sm" label="The week before" disabled={back === MOST_BACK} onClick={() => move(1)} />
        {days.map((day) => {
          const worked = work.get(day)!.length;
          const { events: e, todos: t } = planned.get(day)!;
          const ahead = daysBetween(today, day) > 0;
          const said = ahead ? [e ? plural(e, "event") : "", t ? plural(t, "to-do") : ""].filter(Boolean).join(", ") : worked ? `worked on ${plural(worked, "thing")}` : "";
          return (
            <button key={day} type="button" data-rove="" data-day={day} className={`kasten-week-day${day === today ? " is-today" : ""}`} aria-pressed={shown === day} aria-label={`${longDay(day)}${said ? `: ${said}` : ""}`} title={said || undefined} onClick={() => setPicked(shown === day ? null : day)}>
              <span className="kasten-week-name" data-letter={weekday(day, "narrow")}>
                {weekday(day, "short")}
              </span>
              <span className="kasten-week-date">{Number(day.slice(8))}</span>
              <span className={`kasten-week-count${ahead ? "" : " is-work"}`}>{(ahead ? e + t : worked) || ""}</span>
            </button>
          );
        })}
        <IconButton icon="chevron" size="sm" label="The week after" disabled={back === 0} onClick={() => move(-1)} />
      </div>
      {shown && (
        <ul className="kasten-part-rows" aria-label={longDay(shown)}>
          {work.get(shown)!.map((card) => (
            <li key={card.path}>
              <button type="button" data-rove="" className="kasten-part-row" onClick={(event) => useWorkspace.getState().openPath(card.path, howFrom(event))} {...openMenuHandlers(card.path)}>
                <IconOrEmoji icon={card.icon} />
                <span className="kasten-part-row-text">{card.title}</span>
              </button>
            </li>
          ))}
          <li>
            <button type="button" data-rove="" className="kasten-part-row text-muted" onClick={() => void useWorkspace.getState().openJournal(shown)}>
              <span className="kasten-part-row-text">Open the journal of {longDay(shown)}</span>
            </button>
          </li>
        </ul>
      )}
    </Section>
  );
}
