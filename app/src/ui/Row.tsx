// One line of a list: a mark, the title, quiet facts at the right, and
// actions that show under the pointer, on the keyboard's row and always on a
// touch screen. Their room is kept, so nothing shifts.
//
// In a RowList it is one of the list's rows: it reads its own state (current,
// picked, open beside) from the list's keys, so a step draws two rows and not
// the list, and the list hears its clicks. On its own it is a plain line whose
// title is a button over the whole row: give it `onOpen`.
//
// Hidden actions are `visibility: hidden`, which also keeps them out of the
// Tab order: Tab goes from the list into the current row's buttons only.

import "./rows.css";

import { Children, memo, useSyncExternalStore, type HTMLAttributes, type MouseEvent, type PointerEvent, type ReactNode } from "react";

import { Icon } from "./Icon";
import { useRowList, type ListContext } from "./RowList";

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
  /** Quiet facts at the right, in the order read. In a narrow row the first ones go first. */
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

/** Shows the whole title in a tooltip, only when it is cut. */
export function tipIfCut(event: PointerEvent<HTMLElement>): void {
  const title = event.currentTarget.querySelector<HTMLElement>("[data-cuts]");
  if (!title || title.dataset.tipTitle !== undefined) return;
  if (title.scrollWidth > title.clientWidth) title.title = title.textContent ?? "";
  else title.removeAttribute("title");
}

const CURRENT = 1;
const PICKED = 2;
const OPEN = 4;

/** A row's own part of its list's state in one number, so it is drawn again only when that changes: three flags, then its place. */
function flagsOf({ keys }: ListContext, id: string): number {
  const { state, shape } = keys;
  return (state.current === id ? CURRENT : 0) + (state.picked.has(id) ? PICKED : 0) + (state.peek === id ? OPEN : 0) + 8 * ((shape.at.get(id) ?? -1) + 1);
}

const nothing = () => () => {};

export const Row = memo(function Row({ id, title, children, mark, detail, facts, actions, done, onOpen, size, active, className = "", ...rest }: RowProps) {
  const list = useRowList();
  const read = () => (list ? flagsOf(list, id) : 0);
  const flags = useSyncExternalStore(list ? list.keys.subscribe : nothing, read, read);
  const picked = (flags & PICKED) !== 0;
  const grid = list?.as === "grid";
  const cell = grid ? "gridcell" : undefined;
  const pickable = grid && list.keys.options.pickable === true;
  // Last first: the row lays them out from its right edge, and what does not fit falls off the far end.
  const kept = Children.toArray(facts).reverse();

  const text = (
    <>
      <span className="ui-row-line">
        <span className="ui-row-title" data-cuts="">
          {children ?? title}
        </span>
        {kept.length > 0 && (
          <span className="ui-row-facts">
            {kept.map((fact, i) => (
              <span key={i}>{fact}</span>
            ))}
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
      aria-selected={grid ? (pickable ? picked : undefined) : list ? (flags & CURRENT) !== 0 : undefined}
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
        <span role="gridcell" className="ui-row-pick" data-pick="">
          <span role="checkbox" aria-checked={picked} aria-label={`Pick ${title}`} className="ui-row-check">
            <Icon name="check" className="size-3" strokeWidth={3} />
          </span>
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
        <span role={cell} className="ui-row-actions">
          {actions}
        </span>
      )}
    </div>
  );
});
