// The left column: a quiet field that catches a thought, and under it what
// waits to be sorted, newest first. Items put off are one line at the end,
// which unfolds them.

import { memo, useCallback, useMemo, type DragEvent, type ReactNode } from "react";

import { dayFrom, nearDay, soonDay } from "../../lib/dates";
import type { NoteMeta } from "../../lib/vault/types";
import { EmptyState } from "../../ui/States";
import { Icon } from "../../ui/Icon";
import { Row } from "../../ui/Row";
import { RowMore } from "../../ui/RowMore";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import { SideEdge } from "../../ui/SideEdge";
import type { ListKeys } from "../../ui/useListKeys";
import { WaitingLater } from "../automations/WaitingLater";
import { caughtDay } from "../workspace/capture";
import { dragNotes } from "../workspace/drag";
import { startOf, titleOf } from "../workspace/names";
import { usePrefs } from "../workspace/prefs";
import { Capture } from "../workspace/views/Capture";
import { capturedWords, isFromPhone } from "./from-phone";
import { deferredUntil } from "./queue";
import { clockOf } from "./SourceLine";

/** The heights of a row of two lines (`--row-two`), for the window over a long list. */
const TALL = { comfortable: 64, compact: 54 };

interface Props {
  keys: ListKeys;
  byPath: ReadonlyMap<string, NoteMeta>;
  queue: readonly NoteMeta[];
  later: readonly NoteMeta[];
  laterOpen: boolean;
  onLater(): void;
  /** Only what was caught this week is shown. */
  weekOnly: boolean;
  /** How many came from the phone since the last look. */
  fromPhone: number;
  /** The bar for what is picked. */
  children: ReactNode;
}

const pathOf = (note: NoteMeta) => note.path;

export function ItemList({ keys, byPath, queue, later, laterOpen, onLater, weekOnly, fromPhone, children }: Props) {
  const height = TALL[usePrefs((s) => s.contentDensity)] ?? TALL.comfortable;
  const today = dayFrom(0);
  const waiting = useMemo(() => queue.map(pathOf), [queue]);
  const putOff = useMemo(() => later.map(pathOf), [later]);
  // Every picked item goes along with one of them.
  const onDrag = useCallback(
    (event: DragEvent<HTMLElement>) => {
      const path = event.currentTarget.dataset.row!;
      const { picked } = keys.state;
      dragNotes(event, picked.has(path) ? [...picked] : [path]);
    },
    [keys],
  );
  const row = (path: string) => {
    const note = byPath.get(path);
    return note && <Item note={note} today={today} onDrag={onDrag} />;
  };
  return (
    <div className="inbox-left">
      <Capture quiet className="inbox-capture" onLeave={keys.focus} />
      <div className="inbox-list" data-scroll-list="" data-keep-scroll="inbox list">
        {fromPhone > 0 && <p className="inbox-phone">{capturedWords(fromPhone)}</p>}
        <RowList label="Inbox" keys={keys} wash className="inbox-rows">
          <RowWindow ids={waiting} height={height}>
            {row}
          </RowWindow>
          {queue.length === 0 && <EmptyState title={weekOnly ? "Nothing from this week waits" : "Nothing to sort"} />}
          {later.length > 0 && (
            <div role="row">
              <span role="gridcell">
                <button type="button" className="inbox-later" aria-expanded={laterOpen} onClick={onLater}>
                  <Icon name="chevron" className={`size-3.5 ${laterOpen ? "rotate-90" : ""}`} />
                  {later.length === 1 ? "1 comes back later" : `${later.length.toLocaleString()} come back later`}
                </button>
              </span>
            </div>
          )}
          {laterOpen && (
            <RowWindow ids={putOff} height={height}>
              {row}
            </RowWindow>
          )}
        </RowList>
        {children}
      </div>
      {/* Read a moment later, so at the foot: no row moves for it. */}
      <WaitingLater />
      <SideEdge of="inbox" label="Resize the list" edge="right" min={240} max={640} rest={360} />
    </div>
  );
}

/** When it was caught: the time today, the day before that; or when it comes back. */
function whenOf(note: NoteMeta, today: string): string {
  const until = deferredUntil(note);
  if (until !== null && until > today) return `Back ${soonDay(until, today)}`;
  const day = caughtDay(note);
  return day === today ? clockOf(note) : nearDay(day, today);
}

const Item = memo(function Item({ note, today, onDrag }: { note: NoteMeta; today: string; onDrag: (event: DragEvent<HTMLElement>) => void }) {
  const site = typeof note.props.site === "string" ? note.props.site : "";
  const when = <span key="when">{whenOf(note, today)}</span>;
  const facts = isFromPhone(note) ? [<span key="phone">From your phone</span>, when] : [when];
  const title = titleOf(note);
  return <Row id={note.path} title={title} detail={startOf(note) || site || "\u00a0"} facts={facts} actions={<RowMore id={note.path} title={title} />} draggable onDragStart={onDrag} />;
});
