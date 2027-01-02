// Draws only the groups near what is in view. A group's height is known
// before it is drawn (every row has one height), so the groups above and
// below are only room. Long groups draw their own rows in steps (RowWindow).

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

import { atOnce } from "../../lib/at-once";
import type { ListKeys } from "../../ui/useListKeys";
import type { TaskGroup } from "./filters";

export const HEAD = 32;
export const ROW = 34;
/** Drawn beyond the edges of the view. */
const BEYOND = 600;
/** Drawn before the view has been measured. */
const FIRST = 1400;
/** Where nothing is laid out (in a test) everything is drawn. */
const ALL = [-Infinity, Infinity] as const;

export interface GroupWindow {
  start: number;
  end: number;
  /** Room for the groups not drawn, in pixels. */
  before: number;
  after: number;
  /** Scrolls so that the end of a group, where the next one is typed, is in view. */
  toEnd(group: number): void;
}

/** What each group takes: its header, its rows, and the line to type in. */
export const heightOf = (group: TaskGroup, head: number, folded: boolean, adds: boolean): number => head + (folded ? 0 : (group.items.length + (adds ? 1 : 0)) * ROW);

/** The groups that reach into the part from `top` to `bottom`; `starts` has one more entry than there are groups. */
export function groupsIn(starts: readonly number[], top: number, bottom: number): [number, number] {
  const count = starts.length - 1;
  let start = 0;
  while (start < count - 1 && starts[start + 1]! <= top) start++;
  let end = start;
  while (end < count && starts[end]! < bottom) end++;
  return [start, Math.max(end, Math.min(start + 1, count))];
}

export function useGroupWindow(scroller: RefObject<HTMLElement | null>, keys: ListKeys, heights: readonly number[], head: number): GroupWindow {
  const starts = useMemo(() => {
    let at = 0;
    return [0, ...heights.map((height) => (at += height))];
  }, [heights]);
  const [view, setView] = useState<readonly [number, number]>([0, FIRST]);

  const measure = useCallback(() => {
    const box = scroller.current;
    if (!box) return;
    if (box.clientHeight === 0) return setView(ALL);
    const above = keys.el ? keys.el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop : 0;
    const top = box.scrollTop - above;
    const next = [Math.floor((top - BEYOND) / ROW) * ROW, Math.ceil((top + box.clientHeight + BEYOND) / ROW) * ROW] as const;
    setView((was) => (was[0] === next[0] && was[1] === next[1] ? was : next));
  }, [scroller, keys]);

  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box) return;
    measure();
    box.addEventListener("scroll", measure, { passive: true });
    const sized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(atOnce(measure));
    sized?.observe(box);
    return () => {
      box.removeEventListener("scroll", measure);
      sized?.disconnect();
    };
  }, [scroller, measure, starts]);

  const [start, end] = groupsIn(starts, view[0], view[1]);

  // The keys go to rows of groups that are not drawn: scrolled to first.
  const show = useCallback(
    (at: number) => {
      const box = scroller.current;
      if (!box) return;
      if (at < box.scrollTop + HEAD || at + 2 * ROW > box.scrollTop + box.clientHeight) box.scrollTop = Math.max(0, at - box.clientHeight / 2);
      measure();
    },
    [scroller, measure],
  );
  useLayoutEffect(() => {
    const find = (id: string) => {
      const [lane, place] = keys.shape.where.get(id) ?? [keys.shape.heads.get(id) ?? -1, -1];
      if (lane < 0 || (lane >= start && lane < end)) return false;
      show(starts[lane]! + (place < 0 ? 0 : head + place * ROW));
      return true;
    };
    keys.windows.add(find);
    return () => void keys.windows.delete(find);
  }, [keys, start, end, starts, head, show]);

  const latest = useRef(starts);
  useLayoutEffect(() => {
    latest.current = starts;
  }, [starts]);
  const toEnd = useCallback((group: number) => show((latest.current[group + 1] ?? ROW) - ROW), [show]);
  const last = starts[starts.length - 1]!;
  return { start, end, before: starts[start]!, after: last - starts[end]!, toEnd };
}
