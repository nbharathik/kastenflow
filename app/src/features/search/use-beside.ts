// Where the page of the chosen hit shows: beside the list where there is
// room, and on narrower screens in the side peek, when it is asked for.

import { useCallback, useLayoutEffect, useState, type RefObject } from "react";

import { atOnce } from "../../lib/at-once";
import { usePeek } from "../peek/store";
import { openAt } from "../workspace/page/jump";
import { usePlaceState } from "../workspace/place-state";
import type { Spot } from "./Reader";

/** Width from which the list and a page fit side by side. */
const WIDE = 860;

function useWide(frame: RefObject<HTMLElement | null>): boolean {
  const [wide, setWide] = useState(false);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const look = () => setWide(el.clientWidth >= WIDE);
    look();
    const watch = new ResizeObserver(atOnce(look));
    watch.observe(el);
    return () => watch.disconnect();
  }, [frame]);
  return wide;
}

export interface BesideState {
  /** There is room, and the person has not closed it. */
  reading: boolean;
  /** The row whose page shows, wherever it does. */
  row: string | null;
  /** Shows the page of a row; null closes it. */
  show(row: string | null): void;
  /** Where there is room, the page goes to this row; nothing is opened for it. */
  follow(row: string | null): void;
}

export function useBeside(frame: RefObject<HTMLElement | null>, spotOf: (row: string) => Spot | null): BesideState {
  const wide = useWide(frame);
  const [on, setOn] = usePlaceState("reading", true);
  const [row, setRow] = usePlaceState<string | null>("beside", null);
  const peeked = usePeek((s) => s.peek?.path ?? null);
  const reading = wide && on;
  const inPeek = !wide && row !== null && peeked !== null && spotOf(row)?.path === peeked;
  const show = useCallback(
    (next: string | null) => {
      if (wide) setOn(next !== null);
      if (next === null) return wide ? undefined : usePeek.getState().close();
      setRow(next);
      const spot = wide ? null : spotOf(next);
      // The keys stay in the list, to go on from hit to hit.
      if (spot) openAt(spot.path, { ...spot, quiet: true }, "peek-side");
    },
    [wide, setOn, setRow, spotOf],
  );
  return { reading, row: reading || inPeek ? row : null, show, follow: setRow };
}
