// How much of the row of words fits: with the words, as icons, or the first few of them. Each way is measured as it is drawn, before it is
// painted, so no word is ever cut whatever the size of the letters is.

import { type RefObject, useLayoutEffect, useRef, useState } from "react";

import { type RowNeeds, type RowRoom, rowRoom } from "./slots.ts";
import { PADDING } from "./useOverflow.ts";

const UNKNOWN: RowNeeds = { words: 0, icons: 0 };

/** `groups` is the box of the tools, `pinned` what stays at the right edge, `width` the bar's width and `look` what else changes how wide a tool is. */
export function useRowRoom(groups: RefObject<HTMLElement | null>, pinned: RefObject<HTMLElement | null>, width: number, look: string, on: boolean): RowRoom {
  const [needs, setNeeds] = useState(UNKNOWN);
  const lookOfNeeds = useRef(look);
  const room = on ? rowRoom(width, needs) : "words";

  useLayoutEffect(() => {
    const box = groups.current;
    if (!on || !box || width === 0) return;
    if (lookOfNeeds.current !== look) {
      lookOfNeeds.current = look;
      if (needs.words > 0) return setNeeds(UNKNOWN);
    }
    if (room === "few") return;
    const need = box.scrollWidth + (pinned.current?.offsetWidth ?? 0) + PADDING;
    // The box is as wide as the free room where the tools need less of it.
    if (need > width) setNeeds((now) => (now[room] === need ? now : { ...now, [room]: need }));
  }, [groups, pinned, width, look, on, room, needs]);

  return room;
}
