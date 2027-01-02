// Draws only the lines of cards that are in view, for cards of one height. The
// list's keys find a card that is not drawn through it, as RowWindow does for
// rows. `after` are the cards that follow the pages: those on their way, and "New".

import { Fragment, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

import { useWindow } from "../../../../lib/use-window";
import type { ListKeys } from "../../../../ui/useListKeys";
import { GAP } from "./sizes";

/** Fewer cards are drawn whole. */
const WHOLE = 60;
/** What covers the view's edges: a group's header at the top. */
const COVERED = { top: 40, bottom: 24 };

interface Props {
  ids: readonly string[];
  keys: ListKeys;
  columns: number;
  height: number;
  children(id: string): ReactNode;
  after: readonly ReactNode[];
}

export function CardWindow({ ids, keys, columns, height, children, after }: Props) {
  const lines = Math.ceil((ids.length + after.length) / columns);
  const step = height + GAP;
  const windowed = useWindow<HTMLDivElement>(lines, step, ids.length > WHOLE, COVERED);
  const latest = useRef({ ids, columns, reveal: windowed.reveal });
  useLayoutEffect(() => {
    latest.current = { ids, columns, reveal: windowed.reveal };
  });
  useLayoutEffect(() => {
    const find = (id: string) => {
      const { ids, columns, reveal } = latest.current;
      const at = ids.indexOf(id);
      if (at >= 0) reveal(Math.floor(at / columns));
      return at >= 0;
    };
    keys.windows.add(find);
    return () => void keys.windows.delete(find);
  }, [keys]);
  // A group above that folds or grows moves this one.
  const shape = () => keys.drawn;
  const drawn = useSyncExternalStore(keys.subscribe, shape, shape);
  const { measure } = windowed;
  useLayoutEffect(measure, [measure, drawn, columns]);
  const { start, end } = windowed.range;
  useLayoutEffect(() => {
    keys.keepFocus();
  }, [keys, start, end]);

  const from = start * columns;
  const to = end * columns;
  return (
    <div ref={windowed.list} role="presentation" style={{ paddingTop: windowed.before, paddingBottom: windowed.after }}>
      <div role="presentation" className="kasten-page-cards" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gridAutoRows: height, gap: GAP, paddingBottom: GAP }}>
        {ids.slice(from, to).map((id) => (
          <Fragment key={id}>{children(id)}</Fragment>
        ))}
        {after.slice(Math.max(0, from - ids.length), Math.max(0, to - ids.length))}
      </div>
    </div>
  );
}
