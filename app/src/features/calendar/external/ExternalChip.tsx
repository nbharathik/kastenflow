// An event from a subscribed calendar, on a day: in the calendar's colour,
// with its time before its title. It has no page to open and does not move:
// dragged to a day it makes a note for that day (the event stays where it is,
// and the calendar is never written). A click shows its details
// (EventPopover), in the Calendar's one popover when there is one, else in a
// popover of its own.

import { memo, useContext, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { swatch } from "../../panel/properties/schemas";
import { ActionsContext, toneStyle } from "../actions";
import { carryEvent } from "./event-drag";
import { EventPopover } from "./EventPopover";
import { useShowEvent } from "./EventPopoverProvider";
import { hoursOf } from "./external";
import { useFeeds } from "./store";
import type { EventPart } from "./types";

interface ChipProps {
  part: EventPart;
  /** Two lines, with where it is or which calendar, for the week's columns. */
  large?: boolean;
}

export const ExternalChip = memo(function ExternalChip({ part, large }: ChipProps) {
  const { event } = part;
  const calendar = useFeeds((s) => s.list?.find((c) => c.id === event.calendar));
  const tone = useMemo(() => toneStyle(swatch(calendar?.color)), [calendar?.color]);
  const show = useShowEvent();
  const actions = useContext(ActionsContext);
  const [open, setOpen] = useState(false);
  const chip = useRef<HTMLDivElement>(null);
  const hours = hoursOf(part);
  const days = part.span ? ` (day ${part.span[0]} of ${part.span[1]})` : "";
  const where = event.location ?? calendar?.name ?? "";
  const label = `${hours ? `${hours} ` : ""}${event.title}${days}${calendar ? `, ${calendar.name}` : ""}`;
  const toggle = () => {
    if (show && chip.current) show(part, chip.current);
    else setOpen((o) => !o);
  };
  const onKeyDown = (key: KeyboardEvent<HTMLElement>) => {
    if (key.key !== "Enter" && key.key !== " ") return;
    key.preventDefault();
    toggle();
  };
  return (
    <>
      <div
        ref={chip}
        role="button"
        // In the Calendar the day is the stop in the Tab order, and the arrows go through what is on it.
        tabIndex={actions ? -1 : 0}
        draggable
        onDragStart={(drag) => carryEvent(drag, event)}
        // Whether or not it landed on a day, the days stop lighting up.
        onDragEnd={() => actions?.dragEnd()}
        data-chip={`event:${part.key}`}
        aria-haspopup="dialog"
        aria-expanded={show ? undefined : open}
        aria-label={label}
        title={`${label}\nFrom a subscribed calendar: it only shows here. Drag it to a day to make a note for that day.`}
        className={`kasten-cal-chip is-event${large ? " is-large" : ""}${event.tentative ? " is-tentative" : ""}`}
        style={tone}
        onClick={(click) => {
          click.stopPropagation();
          toggle();
        }}
        onKeyDown={onKeyDown}
      >
        <span className="kasten-cal-chip-title">
          {hours && (
            <time className="kasten-cal-chip-time" dateTime={part.at ?? undefined}>
              {hours}
            </time>
          )}
          {event.title}
          {days && <span className="kasten-cal-chip-days">{days}</span>}
        </span>
        {large && where && <span className="kasten-cal-chip-meta">{where}</span>}
      </div>
      {open && !show && <EventPopover part={part} calendar={calendar} anchor={chip} tone={tone} onClose={() => setOpen(false)} />}
    </>
  );
});
