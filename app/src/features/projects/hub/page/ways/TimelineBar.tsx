// A project's row on the timeline: its name fixed at the left, its bar from
// the day it starts to its deadline with how far it is inside, and small marks
// for its dated to-dos and pages. The bar has the keys (TimelineWay.tsx);
// it is redrawn only when its project, its days or its drag change.

import { memo, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

import { nearDay } from "../../../../../lib/dates";
import { Icon } from "../../../../../ui/Icon";
import { IconOrEmoji } from "../../../../../ui/IconOrEmoji";
import { dayLabel, rangeLabel } from "../../../../calendar/layout";
import { boxOf, carry, DAY_WIDTH, xOf, type Dates, type Grip, type Scale, type Span } from "../../../../tags/views/timeline/layout";
import type { Preview } from "../../../../tags/views/timeline/use-bar-drag";
import { iconOf } from "../../../../workspace/names";
import { progressOf } from "../../hub-model";
import { gripOf, type Dated, type Mark, type TimelineRow } from "./timeline-rows";

/** What the rows ask of the timeline; the same object on every draw. */
export interface RowActs {
  press(event: PointerEvent<HTMLElement>, folder: string, grip: Grip): void;
  open(event: MouseEvent<HTMLElement>, folder: string): void;
  key(event: KeyboardEvent<HTMLElement>, folder: string): void;
  focus(folder: string): void;
  menu(folder: string, at: { x: number; y: number }): void;
  giveDay(folder: string): void;
  mark(event: MouseEvent<HTMLElement>, mark: Mark): void;
}

interface Props {
  row: TimelineRow;
  marks: readonly Mark[];
  span: Span;
  scale: Scale;
  today: string;
  /** The one row Tab reaches. */
  active: boolean;
  beside: boolean;
  preview: Preview | null;
  acts: RowActs;
}

/** Where the bar would run if it were let go now. */
export function carried(row: TimelineRow, preview: Pick<Preview, "grip" | "delta"> | null): Dates {
  const dates = { start: row.start, end: row.end };
  return preview ? carry(dates, gripOf(row, preview.grip), preview.delta) : dates;
}

/** What a dated thing says of itself: "Write the talk, tomorrow". */
export const thingText = (thing: Dated, today: string): string => `${thing.title}${thing.what ? ` ${thing.what}` : ""}, ${nearDay(thing.day, today)}`;

const markText = (mark: Mark, today: string): string => {
  const some = mark.things.slice(0, 4).map((t) => thingText(t, today));
  return mark.things.length > 4 ? `${some.join("; ")}; and ${mark.things.length - 4} more` : some.join("; ");
};

function describe(row: TimelineRow, dates: Dates, today: string, marks: number): string {
  const from = `${row.ownStart ? "from" : "made"} ${dayLabel(dates.start, today)}`;
  const due = row.due ? `deadline ${dayLabel(dates.end!, today)}${row.late ? ", passed" : ""}` : "no deadline";
  return [row.item.title, from, due, marks > 0 ? `${marks} dated ${marks === 1 ? "thing" : "things"}` : ""].filter(Boolean).join(", ");
}

export const TimelineBar = memo(function TimelineBar({ row, marks, span, scale, today, active, beside, preview, acts }: Props) {
  const { item, note, due } = row;
  const dates = carried(row, preview);
  // Days outside the grid are cut off at its edge.
  const from = dates.start < span.from ? span.from : dates.start;
  const to = dates.end! > span.to ? span.to : dates.end!;
  const box = boxOf(from, to < from ? from : to, span.from, scale);
  const shut = item.s.archived || item.s.status === "Done";
  const { percent } = progressOf(item.s);
  const open = due === null && !(preview && gripOf(row, preview.grip) === "end");
  const text = describe(row, dates, today, marks.reduce((n, m) => n + m.things.length, 0));
  return (
    <div
      role="listitem"
      className="kasten-ptl-row"
      data-current={active ? "" : undefined}
      data-beside={beside ? "" : undefined}
      onContextMenu={(event) => {
        event.preventDefault();
        acts.menu(item.folder, { x: event.clientX, y: event.clientY });
      }}
    >
      {/* The page puts what it asks for at the name, which is always in view, and finds the keys on the bar. */}
      <button type="button" tabIndex={-1} data-row={item.folder} className="kasten-ptl-name" data-shut={shut ? "" : undefined} title={`Open ${item.title}`} onClick={(event) => acts.open(event, item.folder)}>
        <IconOrEmoji icon={iconOf({ icon: item.s.icon, kind: "project" })} />
        <span className="kasten-ptl-title">{item.title}</span>
      </button>
      <div className="kasten-ptl-track">
        <div
          role="button"
          tabIndex={active ? 0 : -1}
          data-bar={item.folder}
          data-card={item.folder}
          data-hit={item.folder}
          data-open={open ? "" : undefined}
          data-late={row.late ? "" : undefined}
          data-quiet={shut || item.s.status === "Paused" ? "" : undefined}
          data-made={row.ownStart ? undefined : ""}
          data-carried={preview ? "" : undefined}
          data-fixed={note ? undefined : ""}
          aria-label={text}
          aria-keyshortcuts="ArrowLeft ArrowRight Alt+ArrowLeft Alt+ArrowRight"
          title={text}
          className="kasten-ptl-bar"
          style={{ left: box.left, width: box.width }}
          onPointerDown={(event) => {
            if (!note) return;
            const grip = (event.target as HTMLElement).closest<HTMLElement>("[data-grip]")?.dataset.grip;
            acts.press(event, item.folder, grip === "start" || grip === "end" ? grip : "move");
          }}
          onClick={(event) => acts.open(event, item.folder)}
          onKeyDown={(event) => acts.key(event, item.folder)}
          onFocus={() => acts.focus(item.folder)}
        >
          {!open && percent > 0 && <span className="kasten-ptl-far" aria-hidden="true" style={{ width: `${percent}%` }} />}
          {note && <span data-grip="start" className="kasten-ptl-grip is-start" aria-hidden="true" />}
          {note && <span data-grip="end" className="kasten-ptl-grip is-end" aria-hidden="true" />}
          {preview && (
            <span className="kasten-ptl-days" aria-hidden="true">
              {open ? dayLabel(dates.start, today) : rangeLabel(dates.start, dates.end!, today)}
            </span>
          )}
        </div>
        {!preview &&
          (due ? (
            <span className="kasten-ptl-due" data-late={row.late ? "" : undefined} aria-hidden="true" style={{ left: box.left + box.width }}>
              {nearDay(due, today)}
            </span>
          ) : (
            note &&
            !shut && (
              <button type="button" tabIndex={active ? 0 : -1} className="kasten-ptl-give" aria-label={`Add a deadline to ${item.title}`} title="Add a deadline (D)" style={{ left: box.left + box.width }} onClick={() => acts.giveDay(item.folder)}>
                <Icon name="plus" className="size-3" />
                Deadline
              </button>
            )
          ))}
        {marks.map((mark) =>
          mark.day < span.from || mark.day > span.to ? null : (
            <button
              key={mark.things[0]!.id}
              type="button"
              tabIndex={active ? 0 : -1}
              className="kasten-ptl-mark"
              data-todo={mark.things.some((t) => t.todo) ? "" : undefined}
              data-late={mark.things.some((t) => t.todo && t.day < today) ? "" : undefined}
              aria-label={markText(mark, today)}
              aria-haspopup={mark.things.length > 1 ? "menu" : undefined}
              title={markText(mark, today)}
              style={{ left: xOf(mark.day, span.from, scale) + DAY_WIDTH[scale] / 2 }}
              onClick={(event) => acts.mark(event, mark)}
            >
              <i />
              {mark.things.length > 1 && <span aria-hidden="true">{mark.things.length}</span>}
            </button>
          ),
        )}
      </div>
    </div>
  );
});
