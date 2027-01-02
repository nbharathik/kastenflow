// The pages of a timeline that have no start date, behind a button that says
// how many they are, as over the calendar. Each has a "Set dates" that gives
// it today (and an end, if the view has one) as one change with an Undo; the
// bar is dragged from there to where it belongs.

import { useRef, useState, type MouseEvent } from "react";

import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { iconOf } from "../../../workspace/names";
import { Panel } from "../../bar/Panel";
import type { Item } from "./items";

/** At most as many as a panel is good for. */
const LISTED = 100;

interface NoDatesProps {
  items: readonly Item[];
  /** Whether dates can be written here: not when the start is calculated. */
  canSet: boolean;
  /** The property the timeline starts at, named in the explanation. */
  startKey: string;
  onSet(item: Item): void;
  onOpen(event: MouseEvent<HTMLElement>, id: string): void;
}

export function NoDates({ items, canSet, startKey, onSet, onOpen }: NoDatesProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const more = items.length - LISTED;
  return (
    <>
      <button ref={button} type="button" className="kasten-tl-link" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        {items.length.toLocaleString()} without a date
      </button>
      {open && (
        <Panel label="Pages without a date" anchor={button} onClose={() => setOpen(false)} className="kasten-tl-nodates">
          <p>{canSet ? `These have no “${startKey}” date yet.` : `“${startKey}” is worked out from other properties, and gives these no date.`}</p>
          <ul>
            {items.slice(0, LISTED).map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="kasten-tl-nodates-name"
                  onClick={(event) => {
                    setOpen(false);
                    onOpen(event, item.id);
                  }}
                >
                  <IconOrEmoji icon={iconOf(item.note)} />
                  <span>{item.title}</span>
                </button>
                {canSet && (
                  <button type="button" className="kasten-tl-nodates-set" aria-label={`Set dates for ${item.title}`} onClick={() => onSet(item)}>
                    Set dates
                  </button>
                )}
              </li>
            ))}
          </ul>
          {more > 0 && <p>and {more.toLocaleString()} more</p>}
        </Panel>
      )}
    </>
  );
}
