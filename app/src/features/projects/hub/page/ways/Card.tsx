// One project as a card: what it is about, its next step (ticked right there),
// the last things worked on, how far it is and when it is due.

import { lazy, memo, Suspense, useEffect, useRef, useState, type MouseEvent } from "react";

import { daysBetween, nearDay } from "../../../../../lib/dates";
import { openMenuHandlers } from "../../../../../shell/open-menu";
import { selectItem } from "../../../../../shell/select-entry";
import { lineIcon } from "../../../../../ui/glyph";
import { Icon } from "../../../../../ui/Icon";
import { IconOrEmoji } from "../../../../../ui/IconOrEmoji";
import { StatusMark, type Status } from "../../../../../ui/StatusMark";
import { HiddenMark } from "../../../../hidden-from-ai/HiddenMark";
import { iconOf, readable, titleOf } from "../../../../workspace/names";
import { howFrom, useWorkspace } from "../../../../workspace/store";
import { noteAt } from "../../../../workspace/tree";
import type { TaskKeys } from "../../../tasks/model";
import { openOf, progressOf } from "../../hub-model";
import { agoShort } from "../../hub-text";
import { RECENT, type ProjectItem, type RecentThing } from "../item";
import { tickStep } from "../step-actions";
import type { HubActions } from "../way-props";
import { pauseWords } from "./columns";

const Picture = lazy(() => import("./Pictures"));

export const STATUS_MARKS: Record<string, Status> = { Active: "doing", Paused: "someday", Done: "done" };
const FILES: Record<string, string> = { board: lineIcon("board"), deck: lineIcon("present"), diagram: lineIcon("diagram") };
const NAMES: Record<string, string> = { board: "Whiteboard", deck: "Deck", diagram: "Diagram", card: "Card", highlight: "Highlight", latex: "LaTeX" };

/** The card has been near the screen: its pictures are read then, not before. */
function useNear() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (near || !ref.current) return;
    const watch = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "200px" });
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, [near]);
  return [ref, near] as const;
}

function Thing({ thing, near, tab, now }: { thing: RecentThing; near: boolean; tab: boolean; now: number }) {
  const cover = useWorkspace((s) => (FILES[thing.kind] ? null : (noteAt(s.notes, thing.path)?.cover ?? null)));
  const words = useWorkspace((s) => (FILES[thing.kind] ? "" : readable(noteAt(s.notes, thing.path)?.excerpt ?? "", true)));
  const icon = FILES[thing.kind] ?? iconOf(thing);
  const title = titleOf(thing);
  return (
    <button
      type="button"
      className="kasten-pcard-thing"
      tabIndex={tab ? 0 : -1}
      title={`${title}, ${agoShort(thing.modified, now)}`}
      aria-label={`Open ${title}, ${NAMES[thing.kind] ?? "Page"}`}
      onClick={(event) => useWorkspace.getState().openPath(thing.path, howFrom(event))}
      {...openMenuHandlers(thing.path)}
    >
      <span className="kasten-pcard-picture" aria-hidden="true">
        {near && (FILES[thing.kind] || cover) ? (
          <Suspense fallback={null}>
            <Picture kind={thing.kind} path={thing.path} cover={cover} />
          </Suspense>
        ) : words ? (
          <span className="kasten-pcard-words">{words}</span>
        ) : (
          <IconOrEmoji icon={icon} />
        )}
      </span>
      <span className="kasten-pcard-thing-title">{title}</span>
    </button>
  );
}

/** The deadline in words; "3 days late" when it is over. */
export function deadlineWords(due: string, today: string): string {
  const late = daysBetween(due, today);
  if (late > 0) return `${late} ${late === 1 ? "day" : "days"} late`;
  const day = nearDay(due, today);
  return `Due ${late > -2 ? day.toLowerCase() : day}`;
}

interface Props {
  item: ProjectItem;
  today: string;
  now: number;
  keys: TaskKeys;
  /** It has the tab stop of all the cards. */
  tab: boolean;
  pinned: boolean;
  picked: boolean;
  beside: boolean;
  actions: HubActions;
  onPick(folder: string, through?: boolean): void;
  /** On a board: a press that may become a drag, and what the arrows with Shift do. */
  hint?: string;
}

const own = (event: { target: EventTarget }) => (event.target as HTMLElement).closest("button:not([data-hit])") !== null;

export const Card = memo(function Card({ item, today, now, keys, tab, pinned, picked, beside, actions, onPick, hint }: Props) {
  const { folder, title, s, next, due, standing } = item;
  const [ref, near] = useNear();
  const { done, total, percent } = progressOf(s);
  const paused = pauseWords(item, today);
  const line = s.summary ?? standing?.text;
  const over = s.archived || s.status === "Done";
  const waits = over || s.status === "Paused";
  const stop = tab ? 0 : -1;
  const select = () => selectItem(picked, () => onPick(folder, false));
  return (
    <div
      ref={ref}
      role="listitem"
      className="kasten-pcard"
      data-project={folder}
      data-card={folder}
      data-flip={folder}
      data-picked={picked || undefined}
      data-beside={beside || undefined}
      onClick={(event: MouseEvent) => !own(event) && actions.open(folder, howFrom(event))}
      onAuxClick={(event: MouseEvent) => {
        if (event.button !== 1 || own(event)) return;
        event.preventDefault();
        actions.open(folder, "tab");
      }}
      onContextMenu={(event: MouseEvent) => {
        if (own(event)) return;
        event.preventDefault();
        actions.menu(folder, { x: event.clientX, y: event.clientY }, null, select());
      }}
    >
      <button type="button" className="kasten-pcard-hit" data-hit={folder} tabIndex={stop} aria-label={`Open ${title}`} aria-describedby={hint} />
      <div className="kasten-pcard-head">
        <span className="kasten-pcard-icon">
          <IconOrEmoji icon={iconOf({ icon: s.icon, kind: "project" })} />
          <button type="button" role="checkbox" aria-checked={picked} aria-label={`Pick ${title}`} title="Pick (X)" tabIndex={stop} className="kasten-pcard-check" onClick={(event) => onPick(folder, event.shiftKey)}>
            <Icon name="check" className="size-3" strokeWidth={3} />
          </button>
        </span>
        <h3 className="kasten-pcard-title" title={title}>
          {title}
        </h3>
        {pinned && (
          <span role="img" aria-label="Pinned" title="Pinned" className="kasten-pcard-pin">
            <Icon name="pin" className="size-3 rotate-45" />
          </span>
        )}
        <HiddenMark path={s.path} iconClass="size-3" />
        <button
          type="button"
          className="kasten-pcard-more"
          aria-label={`More for ${title}`}
          title="More"
          aria-haspopup="menu"
          tabIndex={stop}
          onClick={(event) => {
            const box = event.currentTarget.getBoundingClientRect();
            actions.menu(folder, { x: box.left, y: box.bottom + 4 }, event.currentTarget, select());
          }}
        >
          <Icon name="more" className="size-4" />
        </button>
      </div>
      {line && (
        <p className="kasten-pcard-line" title={line}>
          {line}
        </p>
      )}
      {next ? (
        <div className="kasten-pcard-step" data-guessed={item.guessed || undefined}>
          <StepTick tab={tab} title={next.title} status={next.status} onTick={() => void tickStep(next, keys)} />
          <button type="button" className="kasten-pcard-step-title" tabIndex={stop} title={`Open ${next.from ?? next.title}`} onClick={(event) => useWorkspace.getState().openPath(next.path, howFrom(event))}>
            {next.title}
          </button>
          {next.due && <span className={`kasten-pcard-day${next.due < today ? " is-late" : ""}`}>{nearDay(next.due, today)}</span>}
        </div>
      ) : (
        !waits && (
          <button type="button" className="kasten-pcard-add" tabIndex={stop} title="Add the next step (A)" onClick={() => actions.edit(folder, "step")}>
            <Icon name="plus" className="size-3.5" />
            Add the next step
          </button>
        )
      )}
      {item.recent.length > 0 && (
        <div className="kasten-pcard-things">
          {item.recent.slice(0, RECENT).map((thing) => (
            <Thing key={thing.path} thing={thing} near={near} tab={tab} now={now} />
          ))}
        </div>
      )}
      <div className="kasten-pcard-foot">
        {total > 0 && (
          <>
            <span>{openOf(s) > 0 ? `${openOf(s)} open` : "Nothing open"}</span>
            <span className="kasten-pcard-track" role="progressbar" aria-label={`${done} of ${total} to-dos done`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
              <span style={{ transform: `scaleX(${percent / 100})` }} />
            </span>
          </>
        )}
        {paused ? (
          <span className="kasten-pcard-paused" title={`Paused ${paused}`}>
            {paused}
          </span>
        ) : due && !over ? (
          <button type="button" className={`kasten-pcard-due${due < today ? " is-late" : ""}`} tabIndex={stop} title="Move the deadline (D)" onClick={() => actions.edit(folder, "day")}>
            {deadlineWords(due, today)}
          </button>
        ) : (
          s.latest && <span className="kasten-pcard-when">{agoShort(s.latest.modified, now)}</span>
        )}
      </div>
    </div>
  );
});

/** The round mark before the next step; a press ticks it. */
function StepTick({ tab, title, status, onTick }: { tab: boolean; title: string; status: Status; onTick(): void }) {
  return (
    <button type="button" className="ui-status-button" tabIndex={tab ? 0 : -1} aria-label={`Tick ${title}`} title="Done (T)" onClick={onTick}>
      <StatusMark status={status} label="" />
    </button>
  );
}
