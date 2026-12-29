// The project's tree now and as it would be, side by side. They scroll
// together, each at its own length; when a change is picked, both go to its
// pages, which may stand far apart. For looking only: the list has the keys.

import { memo, useLayoutEffect, useMemo, useRef, type RefObject } from "react";

import { useWindow } from "../../lib/use-window";
import { Icon } from "../../ui/Icon";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { count } from "./model";
import type { TreeRow, Trees } from "./trees";

/** A page's line, in pixels. */
const LINE = 28;
/** Longer trees draw only what is in view. */
const WHOLE = 80;

const Line = memo(function Line({ row, lit, onPick }: { row: TreeRow; lit: boolean; onPick(change: string): void }) {
  const change = row.by[0];
  const inside = (
    <>
      <span className="or-icon">{row.icon ? <IconOrEmoji icon={row.icon} /> : <Icon name={row.kind === "card" ? "card" : "page"} className="size-3.5" />}</span>
      <span className="or-name">{row.title}</span>
      {row.said && <span className="or-said">{row.said}</span>}
    </>
  );
  return (
    <li className="or-line" data-mark={row.mark ?? undefined} data-lit={lit || undefined} aria-current={lit ? "true" : undefined} style={{ paddingLeft: `${8 + row.depth * 16}px` }}>
      {change === undefined ? (
        inside
      ) : (
        // The list beside does the same with the keys, so this is no stop of its own.
        <button type="button" tabIndex={-1} title={row.title} onClick={() => onPick(change)}>
          {inside}
        </button>
      )}
    </li>
  );
});

interface TreeProps {
  name: string;
  rows: readonly TreeRow[];
  lit: ReadonlySet<string>;
  /** The scroller the person moves; the other follows. */
  leader: RefObject<HTMLElement | null>;
  onPick(change: string): void;
}

function Tree({ name, rows, lit, leader, onPick }: TreeProps) {
  const box = useRef<HTMLDivElement>(null);
  const windowed = useWindow<HTMLUListElement>(rows.length, LINE, rows.length > WHOLE);
  const { start, end } = windowed.range;
  const at = useMemo(() => {
    const marked = rows.findIndex((row) => lit.has(row.id) && row.mark !== null);
    return marked >= 0 ? marked : rows.findIndex((row) => lit.has(row.id));
  }, [rows, lit]);
  // Brought to the middle when it is out of sight; only for a newly picked change, not for each tick.
  const latest = useRef(at);
  latest.current = at;
  useLayoutEffect(() => {
    const scroller = box.current;
    const top = latest.current * LINE;
    if (!scroller || top < 0) return;
    if (top >= scroller.scrollTop && top + LINE <= scroller.scrollTop + scroller.clientHeight) return;
    leader.current = null;
    scroller.scrollTop = top - (scroller.clientHeight - LINE) / 2;
  }, [lit, leader]);

  const lead = () => {
    leader.current = box.current;
  };
  const follow = () => {
    const mine = box.current;
    if (!mine || leader.current !== mine) return;
    const room = mine.scrollHeight - mine.clientHeight;
    for (const other of mine.closest(".or-trees")?.querySelectorAll<HTMLElement>(".or-scroll") ?? []) if (other !== mine && room > 0) other.scrollTop = (mine.scrollTop / room) * (other.scrollHeight - other.clientHeight);
  };
  return (
    <section className="or-tree">
      <h3 className="or-tree-head">
        {name} <span>{count(rows.length, "page")}</span>
      </h3>
      <div ref={box} className="or-scroll" tabIndex={0} role="region" aria-label={`${name}, ${count(rows.length, "page")}`} onScroll={follow} onPointerEnter={lead} onPointerDown={lead} onWheel={lead} onKeyDown={lead}>
        <ul ref={windowed.list} style={{ paddingTop: windowed.before, paddingBottom: windowed.after }}>
          {rows.slice(start, end).map((row) => (
            <Line key={row.id} row={row} lit={lit.has(row.id)} onPick={onPick} />
          ))}
        </ul>
      </div>
    </section>
  );
}

export function BeforeAfter({ trees, lit, onPick }: { trees: Trees; lit: ReadonlySet<string>; onPick(change: string): void }) {
  const leader = useRef<HTMLElement | null>(null);
  return (
    <div className="or-trees">
      <Tree name="Now" rows={trees.now} lit={lit} leader={leader} onPick={onPick} />
      <Tree name="After" rows={trees.after} lit={lit} leader={leader} onPick={onPick} />
    </div>
  );
}
