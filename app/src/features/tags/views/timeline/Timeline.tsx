// The timeline of a tag database: notes as bars (a start and an end date) or
// markers (a start only) along a scale of days, in lanes by a select
// property, with today's line, opened where its notes are. Dragging a bar or
// its edge, or Alt+←/→ on it, changes its dates in one change with an Undo
// (the calendar's moves, calendar/use-moves.ts); dragging the empty ground
// moves the grid. In a page it is as high as what it shows, the page scrolls
// it, and its scale and its sideways bar stay in sight. Plain CSS, no library.

import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";

import { addDays, dayFrom } from "../../../../lib/dates";
import type { TagView } from "../../../../lib/vault/types";
import { AcrossBar } from "../../../../ui/AcrossBar";
import { openingDay } from "../../../calendar/opening";
import { useMoves } from "../../../calendar/use-moves";
import { optionSwatch } from "../../../panel/properties/schemas";
import { usePeek } from "../../../peek/store";
import { howFromView } from "../../../workspace/store-layout";
import { useWorkspace } from "../../../workspace/store";
import { useFrontActions } from "../../in-front";
import { isBeside, openBeside } from "../beside";
import { countOf, useEntries, useStay } from "../entries";
import { EntriesFoot } from "../EntriesFoot";
import { colorDef } from "../kanban/model";
import { toneOf } from "../kanban/values";
import { useNewPage } from "../new-page";
import type { ViewProps } from "../types";
import { Bar } from "./Bar";
import { Header, Lines } from "./Header";
import { daysOf, laneDef, lanesOf, newDatesTarget, readItems, targetOf, withPending, type Item, type Keys, type Lane } from "./items";
import { actionOf, neighbour } from "./keys";
import { carry, dayAt, scaleOf, viewSpan, widthOf, type Grip, type Scale } from "./layout";
import { NoDates } from "./NoDates";
import { barsIn, drawnWhole, LANE_PAD, placeLanes, ROW_H, rowsOf } from "./place";
import { Tools } from "./Tools";
import { useArea } from "./use-area";
import { useBarDrag } from "./use-bar-drag";
import { useStand } from "./use-stand";

/** How long a page made by a double-click runs at first, long enough to be caught at its edges. */
const NEW_DAYS: Record<Scale, number> = { week: 3, month: 7, quarter: 28 };

interface TimelineProps extends ViewProps {
  keys: Keys;
}

export function Timeline(props: TimelineProps) {
  const { tag, view, schema, notes, keys, onChange, label, inPage = false } = props;
  const today = dayFrom(0);
  const scale = scaleOf(view.scale);
  const scroller = useRef<HTMLDivElement>(null);
  const corner = useRef<HTMLDivElement>(null);
  const moves = useMoves();
  const make = useNewPage(props);
  const entries = useEntries(tag, view, inPage);
  const hint = useId();
  const [active, setActive] = useState<string | null>(null);
  const shownBeside = usePeek((s) => s.peek?.path ?? null);
  const follow = useRef<string | null>(null);
  const goTo = useRef<string | null>(null);

  const { dated, undated } = useMemo(() => readItems(notes, keys), [notes, keys]);
  const items = useMemo(() => withPending(dated, moves.pending), [dated, moves.pending]);
  const def = laneDef(view, schema);
  const lanes = useMemo(() => lanesOf(items, def), [items, def]);
  // A bar has its option's colour, of what the view is coloured by or else its lane's.
  const paint = colorDef(view, schema) ?? (def?.type === "relation" ? null : def);

  // The days the grid covers change only when the first or last date does.
  const [first, last] = useMemo(() => reach(items, today), [items, today]);
  const span = useMemo(() => viewSpan([first, last], today, scale), [first, last, today, scale]);

  // Each lane's bars in rows, the first rows where the view asks for no more, and all the rows in order for the arrow keys.
  const placed = useMemo(() => placeLanes(lanes, span.from, scale, entries), [lanes, span.from, scale, entries]);
  const all = useMemo(() => items.map((item) => item.note), [items]);
  const drawn = useMemo(() => placed.flatMap((lane) => lane.bars.map((bar) => bar.item.note)), [placed]);
  useStay(entries, all, drawn);
  const rows = useMemo(() => rowsOf(placed), [placed]);
  const activeId = active && rows.some((row) => row.some((bar) => bar.id === active)) ? active : (rows.find((r) => r.length > 0)?.[0]?.id ?? null);

  // Handlers read the latest state from here, so the bars are not redrawn for nothing.
  const latest = useRef({ items, keys, rows, entries, move: moves.move });
  useLayoutEffect(() => {
    latest.current = { items, keys, rows, entries, move: moves.move };
  });

  // Today, or the notes nearest to it while its month has none.
  const opens = useMemo(() => openingDay(items.map((i) => ({ start: i.dates!.start, end: i.dates!.end ?? i.dates!.start })), today), [items, today]);
  const stand = useStand({ scroller, names: corner, from: span.from, scale, day: opens, share: 1 / 2 });
  // After the place is set above: only the bars in view are drawn.
  const area = useArea(scroller, placed, inPage);
  const whole = useMemo(() => drawnWhole(placed), [placed]);

  // The bar an arrow key went to is drawn by now, wherever it stands.
  useLayoutEffect(() => {
    const id = goTo.current;
    goTo.current = null;
    if (id) barElement(scroller.current, id)?.focus();
  });
  // A bar moved by key may leave the screen: it is brought back into view.
  useLayoutEffect(() => {
    const id = follow.current;
    if (!id) return;
    follow.current = null;
    barElement(scroller.current, id)?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  });

  const drag = useBarDrag(scroller, scale, (id, grip, delta) => change(id, grip, delta, false));

  function change(id: string, grip: Grip, delta: number, later: boolean) {
    const { items, keys: used, entries: now, move } = latest.current;
    const item = items.find((i) => i.id === id);
    if (!item?.dates || item.locked) return;
    const next = carry(item.dates, grip, delta);
    if (next.start === item.dates.start && next.end === item.dates.end) return;
    // Let go where many stand already, it stays in sight.
    if (now.most !== Infinity) now.hold([id]);
    const target = targetOf(item, used);
    move(target, daysOf(next, target), later);
    if (later) follow.current = id;
  }

  const open = useCallback((event: MouseEvent<HTMLElement>, id: string) => {
    useWorkspace.getState().openPath(id, howFromView(event));
  }, []);
  const onKey = useCallback((event: KeyboardEvent<HTMLElement>, id: string) => {
    const action = actionOf(event.nativeEvent);
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    if (action.kind === "open") return void useWorkspace.getState().openPath(id, "peek");
    if (action.kind === "beside") return openBeside(isBeside(id) ? null : id);
    if (action.kind === "shift") return change(id, action.grip, action.days, true);
    const next = neighbour(latest.current.rows, id, action.step);
    if (next && next !== id) {
      goTo.current = next;
      setActive(next);
    }
  }, []);
  const setDates = (item: Item) => {
    const { target, days } = newDatesTarget(item, keys, today);
    moves.move(target, days);
    if (entries.most !== Infinity) entries.hold([item.id]);
  };

  /** A page on the day that was double-clicked, in that lane, beside the timeline with its title ready to type. */
  const newAt = async (event: MouseEvent<HTMLElement>, lane: Lane) => {
    if (keys.startLocked || (event.target as HTMLElement).closest("[data-bar]")) return;
    const day = dayAt(event.clientX - event.currentTarget.getBoundingClientRect().left, span.from, scale);
    const end = keys.end !== null && !keys.endLocked ? { [keys.end]: addDays(day, NEW_DAYS[scale] - 1) } : {};
    const option = def && def.type !== "relation" && def.options.includes(lane.key) ? { [def.key]: def.type === "multi_select" ? [lane.key] : lane.key } : {};
    const made = await make("", { [keys.start]: day, ...end, ...option }, true);
    if (made) openBeside(made.path);
  };

  const saveScale = (next: string) => {
    const kept: TagView = { ...view, start: keys.start, scale: next as Scale };
    if (keys.end) kept.end = keys.end;
    onChange(kept);
  };
  // The palette's way to Today and the scale (see tags/commands.ts).
  useFrontActions("timeline", scroller, { today: () => stand.goTo(today, true), setScale: saveScale });

  const stays = inPage ? " ui-stays" : "";
  return (
    <div className={`kasten-tl${def ? " has-lanes" : ""}${inPage ? " is-in-page" : ""}`} data-scale={scale}>
      <Tools scale={scale} onScale={saveScale} onStep={stand.step} onToday={() => stand.goTo(today, true)}>
        {undated.length > 0 && <NoDates items={undated} canSet={!keys.startLocked} startKey={keys.start} onSet={setDates} onOpen={open} />}
      </Tools>
      <span id={hint} className="sr-only">
        Arrow keys move between bars. Alt with left or right arrow shifts the dates by a day, and with Shift moves the end. Enter opens the page, Space opens it beside.
      </span>
      {items.length === 0 && (
        <p className="kasten-tl-empty" role="note">
          {undated.length > 0 ? `None of these pages has a “${keys.start}” date yet.` : "No pages here yet"}
        </p>
      )}
      <div
        ref={scroller}
        className={`kasten-tl-scroll ${inPage ? "ui-across-box" : "ui-bars"}`}
        data-keep-scroll={`timeline ${tag}`}
        role="group"
        aria-label={label ?? `Timeline of notes tagged #${tag}`}
        onPointerDown={stand.onPointerDown}
      >
        <div className="kasten-tl-grid" style={{ gridTemplateColumns: `var(--tl-names) ${widthOf(span, scale)}px` }}>
          <Lines span={span} scale={scale} today={today} />
          <div ref={corner} className={`kasten-tl-corner${stays}`} />
          <Header span={span} scale={scale} today={today} stays={inPage} />
          {placed.map((place) => (
            <div key={place.lane.key} className="kasten-tl-lane" role="presentation">
              {def && (
                <div className="kasten-tl-label" title={place.lane.label}>
                  {def.type !== "relation" && <i aria-hidden="true" style={def.options.includes(place.lane.key) ? { background: optionSwatch(place.lane.key, def.options).fg } : undefined} />}
                  <span>{place.lane.label}</span>
                  <span className="kasten-tl-count">{place.lane.items.length}</span>
                </div>
              )}
              <div className="kasten-tl-track" role="group" aria-label={place.lane.label || "Notes"} style={{ height: place.height }} onDoubleClick={(event) => void newAt(event, place.lane)}>
                {barsIn(place, area, [activeId, drag.preview?.id], whole).map(({ item, row, inside, holds }) => (
                  <Bar
                    key={item.id}
                    item={item}
                    from={span.from}
                    scale={scale}
                    top={LANE_PAD + row * ROW_H}
                    inside={inside}
                    holds={holds}
                    tone={toneOf(item.note, paint)}
                    today={today}
                    active={item.id === activeId}
                    open={item.id === shownBeside}
                    preview={drag.preview?.id === item.id ? drag.preview : null}
                    hint={hint}
                    onPress={drag.press}
                    onOpen={open}
                    onKey={onKey}
                    onFocusBar={setActive}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      {inPage && <AcrossBar of={scroller} />}
      <EntriesFoot entries={entries} count={countOf(placed.map((lane) => lane.count))} view={view} inPage={inPage} onChange={onChange} />
    </div>
  );
}

/** The first and last day any of the items holds, today among them. */
function reach(items: readonly Item[], today: string): [string, string] {
  let [first, last] = [today, today];
  for (const { dates } of items) {
    const { start, end } = dates!;
    for (const day of end === null ? [start] : [start, end]) {
      if (day < first) first = day;
      if (day > last) last = day;
    }
  }
  return [first, last];
}

function barElement(root: HTMLElement | null, id: string): HTMLElement | undefined {
  return [...(root?.querySelectorAll<HTMLElement>("[data-bar]") ?? [])].find((el) => el.dataset.bar === id);
}
