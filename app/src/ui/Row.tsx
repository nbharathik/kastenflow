// One line of a list: a mark, the title, quiet facts at the right, and what
// can be done with it. Its buttons are always there; only "…" (`aria-haspopup`)
// waits for the pointer or the keyboard, in room that is kept, so nothing
// shifts and little changes as the pointer passes by.
//
// In a RowList it is one of the list's rows: it reads its own state (current,
// picked, open beside) from the list's keys, so a step draws two rows and not
// the list, and the list hears its clicks. On its own it is a plain line whose
// title is a button over the whole row: give it `onOpen`.
//
// Tab goes from the list into the current row's buttons only (`useRowStops`).

import "./rows.css";

import { Children, memo, useLayoutEffect, useRef, useSyncExternalStore, type HTMLAttributes, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from "react";

import { Icon } from "./Icon";
import { useRowList, type ListContext } from "./RowList";
import { cutAfterLines } from "./tip";

export interface RowProps extends Omit<HTMLAttributes<HTMLDivElement>, "title" | "id" | "role"> {
  /** The row's id in its list. */
  id: string;
  /** Its name. Cut with an ellipsis, with all of it in a tooltip. */
  title: string;
  /** The title as drawn, where it is more than its text (the words found, marked). */
  children?: ReactNode;
  /** A StatusMark, an icon or an emoji. */
  mark?: ReactNode;
  /** A second line under the title; the row is then taller. */
  detail?: ReactNode;
  /** Quiet facts at the right, in the order read. In a narrow row the first ones go first; the last one keeps its place. */
  facts?: ReactNode;
  /** Small buttons (IconButton size="sm"). */
  actions?: ReactNode;
  /** Finished: the title steps back. */
  done?: boolean;
  /** For a row on its own: opens it. The same function on every draw. */
  onOpen?: (id: string, event: MouseEvent) => void;
  /** For a row on its own: 34 px, or 28. */
  size?: "list" | "nav";
  /** For a row on its own: it is the one shown. */
  active?: boolean;
}

/** Shows the whole of a title or a fact in a tooltip, only where it is cut: at its end, or after the lines a card has for it. */
export function tipIfCut(event: PointerEvent<HTMLElement>): void {
  for (const part of event.currentTarget.querySelectorAll<HTMLElement>("[data-cuts]")) {
    if (part.dataset.tipTitle !== undefined) continue;
    const cut = [part, ...part.children].some((el) => (el.scrollWidth > el.clientWidth && el.clientWidth > 0) || cutAfterLines(el));
    if (cut) part.title = part.textContent ?? "";
    else part.removeAttribute("title");
  }
}

const CURRENT = 1;
const PICKED = 2;
const OPEN = 4;

/** A row's own part of its list's state in one number, so it is drawn again only when that changes: three flags, then its place. */
function flagsOf({ keys }: ListContext, id: string): number {
  const { state, drawn } = keys;
  return (state.current === id ? CURRENT : 0) + (state.picked.has(id) ? PICKED : 0) + (state.peek === id ? OPEN : 0) + 8 * ((drawn.at.get(id) ?? -1) + 1);
}

const nothing = () => () => {};

/** For a row that a view draws itself in a RowList: whether the keys are on it, and whether it is picked. It is drawn again only when that changes. */
export function useRowState(id: string): { current: boolean; picked: boolean } {
  const keys = useRowList()?.keys;
  const read = () => (keys?.state.current === id ? CURRENT : 0) + (keys?.state.picked.has(id) ? PICKED : 0);
  const flags = useSyncExternalStore(keys ? keys.subscribe : nothing, read, read);
  return { current: (flags & CURRENT) !== 0, picked: (flags & PICKED) !== 0 };
}

/** In a list of many rows Tab stops only at the buttons of the one the keys are on, though all of them are in sight. */
export function useRowStops(inList: boolean, current: boolean): RefObject<HTMLSpanElement | null> {
  const box = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    if (!inList) return;
    for (const button of box.current?.querySelectorAll<HTMLElement>("button, a") ?? []) button.tabIndex = current ? 0 : -1;
  });
  return box;
}

export const Row = memo(function Row({ id, title, children, mark, detail, facts, actions, done, onOpen, size, active, className = "", ...rest }: RowProps) {
  const list = useRowList();
  const read = () => (list ? flagsOf(list, id) : 0);
  const flags = useSyncExternalStore(list ? list.keys.subscribe : nothing, read, read);
  const picked = (flags & PICKED) !== 0;
  const grid = list?.as === "grid";
  const cell = grid ? "gridcell" : undefined;
  const pickable = grid && list.keys.options.pickable === true;
  // A row that cannot be picked among some that can keeps the room.
  const picks = pickable && (list.keys.options.mayPick?.(id) ?? true);
  const buttons = useRowStops(list !== null, (flags & CURRENT) !== 0);
  // The last fact (a date, as a rule) has a place of its own. The others are laid out from the right, so last first: what does not fit falls off the far end.
  const kept = Children.toArray(facts).map((fact) => (typeof fact === "string" ? <span key={fact}>{fact}</span> : fact));
  const last = kept.pop();

  const text = (
    <>
      <span className="ui-row-line">
        <span className="ui-row-title" data-cuts="">
          {children ?? title}
        </span>
        {kept.length > 0 && (
          <span className="ui-row-facts">
            {kept.reverse().map((fact, i) => (
              <span key={i} className="ui-row-fact" data-cuts="">
                {fact}
              </span>
            ))}
          </span>
        )}
        {last !== undefined && (
          <span className="ui-row-fact is-last" data-cuts="">
            {last}
          </span>
        )}
      </span>
      {detail !== undefined && <span className="ui-row-detail">{detail}</span>}
    </>
  );
  return (
    <div
      {...rest}
      id={list?.keys.domId(id)}
      data-row={id}
      data-flip={id}
      role={list ? (grid ? "row" : "option") : undefined}
      aria-selected={grid ? (picks ? picked : undefined) : list ? (flags & CURRENT) !== 0 : undefined}
      aria-rowindex={grid && flags >= 8 ? flags >> 3 : undefined}
      aria-current={flags & OPEN ? "true" : undefined}
      data-current={flags & CURRENT ? "" : undefined}
      data-picked={picked ? "" : undefined}
      data-open={flags & OPEN || active ? "" : undefined}
      data-done={done ? "" : undefined}
      className={`ui-row${detail !== undefined ? " is-two" : ""}${size ? ` is-${size}` : ""} ${className}`}
      onPointerEnter={tipIfCut}
    >
      {pickable && (
        <span role="gridcell" className="ui-row-pick" data-pick={picks ? "" : undefined}>
          {picks && (
            <span role="checkbox" aria-checked={picked} aria-label={`Pick ${title}`} className="ui-row-check">
              <Icon name="check" className="size-3" strokeWidth={3} />
            </span>
          )}
        </span>
      )}
      {mark !== undefined && (
        <span role={cell} className="ui-row-mark">
          {mark}
        </span>
      )}
      {list ? (
        <span role={cell} className="ui-row-main">
          {text}
        </span>
      ) : (
        <button type="button" className="ui-row-main" aria-current={active ? "true" : undefined} onClick={onOpen && ((event) => onOpen(id, event))}>
          {text}
        </button>
      )}
      {actions !== undefined && list?.as !== "listbox" && (
        <span ref={buttons} role={cell} className="ui-row-actions">
          {actions}
        </span>
      )}
    </div>
  );
});
