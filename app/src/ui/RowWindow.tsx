// Draws only the rows of a long list that are in view, for rows of one
// height. In a grouped list each group has a window of its own, so headers
// still stick. The list's keys find a row that is not drawn through it.

import { Fragment, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

import { useWindow } from "../lib/use-window";
import { useRowList } from "./RowList";

/** Shorter lists are drawn whole: windowing would save nothing. */
const WHOLE = 80;
/** A group's header sticks to the top of the view, over the rows. */
const HEADER = 32;

interface RowWindowProps {
  ids: readonly string[];
  /** The rows' height in pixels: 34, 28, or what the rows here have. */
  height?: number;
  /** One row. It is called for the rows in view as they change, so give it a memoised component. */
  children: (id: string) => ReactNode;
}

const nothing = () => () => {};

export function RowWindow({ ids, height = 34, children }: RowWindowProps) {
  const keys = useRowList()?.keys;
  const windowed = useWindow<HTMLDivElement>(ids.length, height, ids.length > WHOLE, { top: HEADER, bottom: height });
  const latest = useRef({ ids, reveal: windowed.reveal });
  useLayoutEffect(() => {
    latest.current = { ids, reveal: windowed.reveal };
  });
  useLayoutEffect(() => {
    if (!keys) return;
    const find = (id: string) => {
      const at = latest.current.ids.indexOf(id);
      if (at >= 0) latest.current.reveal(at);
      return at >= 0;
    };
    keys.windows.add(find);
    return () => void keys.windows.delete(find);
  }, [keys]);
  // A group above that folds or grows moves this one, and neither scrolls nor resizes anything: looked at again whenever the list has changed.
  const shape = () => keys?.drawn;
  const drawn = useSyncExternalStore(keys ? keys.subscribe : nothing, shape, shape);
  const { measure } = windowed;
  useLayoutEffect(measure, [measure, drawn]);
  const { start, end } = windowed.range;
  // The row with the focus may just have been scrolled out of what is drawn.
  useLayoutEffect(() => {
    keys?.keepFocus();
  }, [keys, start, end]);
  return (
    <div ref={windowed.list} role="presentation" style={{ paddingTop: windowed.before, paddingBottom: windowed.after }}>
      {ids.slice(start, end).map((id) => (
        <Fragment key={id}>{children(id)}</Fragment>
      ))}
    </div>
  );
}
