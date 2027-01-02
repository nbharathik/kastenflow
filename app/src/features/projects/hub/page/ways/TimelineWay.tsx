// The projects over time: a row for each, its bar from the day it starts to
// its deadline, today as a line. A bar is dragged by its body or an end, or
// moved with ← and → (Shift: a week, Alt: only the end); each is one change
// with one Undo. The tools, the scale, the drag and the writing are those of
// the timeline of pages and of the calendar. It is as high as its rows: the
// page scrolls it, and its scale and its sideways bar stay in sight.

import "../../../../tags/views/timeline/timeline.css";
import "./timeline-way.css";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/shallow";

import { say } from "../../../../../lib/say";
import type { TagSchema } from "../../../../../lib/vault/types";
import { PointMenu } from "../../../../../shell/PointMenu";
import { AcrossBar } from "../../../../../ui/AcrossBar";
import { dateItems } from "../../../../calendar/dates";
import { dayLabel, rangeLabel } from "../../../../calendar/layout";
import { useMoves } from "../../../../calendar/use-moves";
import { Header, Lines } from "../../../../tags/views/timeline/Header";
import { carry, widthOf, xOf, type Grip, type Scale } from "../../../../tags/views/timeline/layout";
import { Tools } from "../../../../tags/views/timeline/Tools";
import { useBarDrag } from "../../../../tags/views/timeline/use-bar-drag";
import { useStand } from "../../../../tags/views/timeline/use-stand";
import { useTags } from "../../../../tags/store";
import { openAt } from "../../../../workspace/page/jump";
import { usePlaceState } from "../../../../workspace/place-state";
import { usePrefs } from "../../../../workspace/prefs";
import { howFrom, useWorkspace } from "../../../../workspace/store";
import { noteAt } from "../../../../workspace/tree";
import type { WayProps } from "../way-props";
import { thingText, TimelineBar, type RowActs } from "./TimelineBar";
import { keepScale, readScale } from "./timeline-memory";
import { daysOf, datedOf, gripOf, marksOf, rowOf, spanOf, targetOf, type Dated, type Mark } from "./timeline-rows";

const NO_SCHEMAS: readonly TagSchema[] = [];
const NO_MARKS: readonly Mark[] = [];
/** Scrolling settles this long before its place is kept. */
const KEEP_MS = 200;
/** How far across the width today stands, as it opens. */
const SHARE = 1 / 3;

interface Several {
  things: readonly Dated[];
  x: number;
  y: number;
}

const openThing = (thing: Dated, how: ReturnType<typeof howFrom>) => (thing.line === undefined ? useWorkspace.getState().openPath(thing.path, how) : openAt(thing.path, { find: [thing.title] }, how));

export function TimelineWay({ items, groups, group, today, beside, actions }: WayProps) {
  const vault = useWorkspace((s) => s.client?.label ?? "");
  const notes = useWorkspace((s) => s.notes);
  const schemas = useTags((s) => s.schemas) ?? NO_SCHEMAS;
  const [scale, setScale] = useState<Scale>(() => readScale(vault));
  const [kept, setKept] = usePlaceState<string | null>("projects timeline day", null);
  const [active, setActive] = usePlaceState<string | null>("projects timeline row", null);
  const [several, setSeveral] = useState<Several | null>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const corner = useRef<HTMLDivElement>(null);
  const moves = useMoves();

  // The pages as they are this moment: the items follow a little later, and a bar let go must not jump back meanwhile.
  const pages = useWorkspace(useShallow((s) => items.map((i) => noteAt(s.notes, i.s.path) ?? i.note)));
  const rows = useMemo(() => new Map(items.map((item, i) => [item.folder, rowOf(item, pages[i] ?? null, moves.pending, today)])), [items, pages, moves.pending, today]);
  const dated = useMemo(() => datedOf(items, dateItems(notes, schemas)), [items, notes, schemas]);
  const marks = useMemo(() => new Map([...dated].map(([folder, things]) => [folder, marksOf(things, scale)])), [dated, scale]);
  const { from, to } = useMemo(() => spanOf([...rows.values()], marks, today, scale), [rows, marks, today, scale]);
  // The same object while its days are: most rows are then not drawn again.
  const span = useMemo(() => ({ from, to }), [from, to]);
  const width = widthOf(span, scale);
  const order = useMemo(() => groups.flatMap((g) => g.items.map((i) => i.folder)), [groups]);
  const current = active !== null && rows.has(active) ? active : (order[0] ?? null);

  // It opens at today, or where it was left.
  const [opens] = useState(kept ?? today);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const stand = useStand({
    scroller,
    names: corner,
    from,
    scale,
    day: opens,
    share: SHARE,
    onSeen(day) {
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setKept(day), KEEP_MS);
    },
  });

  const pick = (next: Scale) => {
    setScale(next);
    keepScale(vault, next);
  };

  const change = (folder: string, grip: Grip, delta: number, byKey: boolean) => {
    const row = rows.get(folder);
    const target = row && targetOf(row, grip);
    if (!row || !target) {
      if (byKey && row) say(row.note ? "It has no deadline to move. D gives it one." : "Its page is still being read", { about: "project days" });
      return;
    }
    const dates = carry({ start: row.start, end: row.end }, gripOf(row, grip), delta);
    if (dates.start === row.start && dates.end === row.end) return;
    actions.moved();
    moves.move(target, daysOf(target, dates), byKey);
    if (!byKey) return;
    say(target.keys.length > 1 && grip === "move" ? rangeLabel(dates.start, dates.end!, today) : gripOf(row, grip) === "start" ? `Starts ${dayLabel(dates.start, today)}` : `Deadline ${dayLabel(dates.end!, today)}`, { about: "project days" });
    follow.current = gripOf(row, grip) === "start" ? dates.start : dates.end!;
  };
  // An end moved by key may leave the view: the grid goes along.
  const follow = useRef<string | null>(null);
  useLayoutEffect(() => {
    const day = follow.current;
    const el = scroller.current;
    follow.current = null;
    if (!day || !el) return;
    const x = xOf(day, from, scale);
    const room = el.clientWidth - (corner.current?.offsetWidth ?? 0);
    if (x < el.scrollLeft + 24) el.scrollLeft = Math.max(0, x - 48);
    else if (x > el.scrollLeft + room - 72) el.scrollLeft = x - room + 120;
  });

  const drag = useBarDrag(scroller, scale, (folder, grip, delta) => change(folder, grip, delta, false));

  const goRow = (folder: string | undefined) => {
    if (!folder) return;
    const bar = [...(scroller.current?.querySelectorAll<HTMLElement>("[data-bar]") ?? [])].find((el) => el.dataset.bar === folder);
    setActive(folder);
    // Up and down only: the days in view stay.
    bar?.focus({ preventScroll: true });
    bar?.closest(".kasten-ptl-row")?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    if (beside !== null && beside !== folder) actions.peek(folder);
  };

  // The rows are given one object that never changes and reads the latest from here.
  const latest = useRef<RowActs>(null!);
  useLayoutEffect(() => {
    latest.current = {
      press: drag.press,
      open: (event, folder) => actions.open(folder, howFrom(event)),
      focus: (folder) => setActive(folder),
      menu: (folder, at) => actions.menu(folder, at, null),
      giveDay: (folder) => actions.edit(folder, "day"),
      mark(event, mark) {
        if (mark.things.length === 1) return void openThing(mark.things[0]!, howFrom(event));
        const box = event.currentTarget.getBoundingClientRect();
        anchor.current = event.currentTarget;
        setSeveral((was) => (was?.things === mark.things ? null : { things: mark.things, x: box.left, y: box.bottom + 4 }));
      },
      key(event, folder) {
        if (event.target !== event.currentTarget || event.ctrlKey || event.metaKey) return;
        const at = order.indexOf(folder);
        const plain = !event.altKey && !event.shiftKey;
        const sideways = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        const box = event.currentTarget.getBoundingClientRect();
        if (sideways) change(folder, event.altKey ? "end" : "move", sideways * (event.shiftKey ? 7 : 1), true);
        else if (event.key === "Enter") actions.open(folder, howFrom(event));
        else if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) actions.menu(folder, { x: Math.max(box.left, corner.current?.getBoundingClientRect().right ?? 0), y: box.bottom + 4 }, null);
        else if (!plain) return;
        else if (event.key === "ArrowDown") goRow(order[at + 1]);
        else if (event.key === "ArrowUp") {
          // At the top the page has the key: the line above is next.
          if (at === 0) return;
          goRow(order[at - 1]);
        } else if (event.key === "Home") goRow(order[0]);
        else if (event.key === "End") goRow(order[order.length - 1]);
        else if (usePrefs.getState().singleKeys && /^[sd]$/i.test(event.key)) actions.edit(folder, event.key.toLowerCase() === "s" ? "status" : "day");
        else if (event.key === " ") actions.peek(beside === folder ? null : folder);
        else return;
        event.preventDefault();
        event.stopPropagation();
      },
    };
  });
  const acts = useMemo<RowActs>(
    () => ({
      press: (...a) => latest.current.press(...a),
      open: (...a) => latest.current.open(...a),
      key: (...a) => latest.current.key(...a),
      focus: (...a) => latest.current.focus(...a),
      menu: (...a) => latest.current.menu(...a),
      giveDay: (...a) => latest.current.giveDay(...a),
      mark: (...a) => latest.current.mark(...a),
    }),
    [],
  );

  return (
    <div className="kasten-ptl">
      <Tools scale={scale} onScale={pick} onStep={stand.step} onToday={() => stand.goTo(today, true)} />
      <div ref={scroller} className="kasten-ptl-scroll ui-across-box" onPointerDown={stand.onPointerDown}>
        <div className="kasten-ptl-grid" style={{ width: `calc(var(--tl-names) + ${width}px)` }}>
          <Lines span={span} scale={scale} today={today} />
          <div className="kasten-ptl-top ui-stays">
            <div ref={corner} className="kasten-ptl-corner" />
            <Header span={span} scale={scale} today={today} stays={false} />
          </div>
          {groups.map((g) => (
            <div key={g.id} role="group" aria-label={g.name}>
              {group !== "none" && (
                <div className="kasten-ptl-group">
                  <span>
                    <b>{g.name}</b> {g.items.length.toLocaleString()}
                  </span>
                </div>
              )}
              <div role="list" aria-label={g.name}>
                {g.items.map((item) => (
                  <TimelineBar
                    key={item.folder}
                    row={rows.get(item.folder)!}
                    marks={marks.get(item.folder) ?? NO_MARKS}
                    span={span}
                    scale={scale}
                    today={today}
                    active={item.folder === current}
                    beside={item.folder === beside}
                    preview={drag.preview?.id === item.folder ? drag.preview : null}
                    acts={acts}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <AcrossBar of={scroller} />
      {several && (
        <PointMenu
          x={several.x}
          y={several.y}
          label="Dated things"
          anchor={anchor}
          onClose={() => setSeveral(null)}
          items={several.things.map((thing) => ({ label: thingText(thing, today), onSelect: () => openThing(thing, "here") }))}
        />
      )}
    </div>
  );
}
