// A list of `Row`s that the keyboard drives (useListKeys.ts).
//
// For screen readers it is a grid: the list is the one stop in the Tab order
// and names its current row, each row is a `row`, and its parts (the
// checkbox, the title with its facts, the buttons) are cells. A listbox would
// say the same with less, but an option may not hold a checkbox or a button,
// and these rows do. `as="listbox"` is for the other kind: results under a
// search field that keeps the focus, whose rows only open. `as="tree"` is the
// sidebar: rows that hold rows, drawn by the view itself (`useRowState`).
//
// The rows need no handlers of their own. Clicks, the pointer and the menu
// are heard here once and matched to a row by its `data-row`, so a list of
// thousands makes no closures and its rows stay memoised.

import "./rows.css";

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, type HTMLAttributes, type MouseEvent, type PointerEvent, type ReactNode } from "react";

import { useFlip, useNow } from "../lib/flip";
import { ROW_OPENED, useListState, type ListGroup, type ListKeys } from "./useListKeys";

/** What the list is to screen readers. */
export type ListRole = "grid" | "listbox" | "tree";

export interface ListContext {
  keys: ListKeys;
  as: ListRole;
}

/** The list a row stands in, if it stands in one. */
export const RowListContext = createContext<ListContext | null>(null);
export const useRowList = () => useContext(RowListContext);

/** What a click in a row belongs to, rather than to the row. */
const OWN = "button, a, input, select, textarea, label, summary, [contenteditable='true'], [data-own-click]";

export interface RowListProps extends Omit<HTMLAttributes<HTMLDivElement>, "children" | "role" | "id"> {
  /** What the list is, for screen readers. */
  label: string;
  keys: ListKeys;
  as?: ListRole;
  /** "list": 34 px with a line under each row. "nav": 28 px, rounded, no lines, for a sidebar or a panel. */
  size?: "list" | "nav";
  /** Rows take their places at once instead of gliding: while a filter is typed, where every key changes the list. */
  still?: boolean;
  /** Keeps room under the last row while a PickBar floats over the list. */
  room?: boolean;
  /** The current row is washed grey instead of ringed, and stays so: for a list whose chosen row is shown in full beside it. */
  wash?: boolean;
  children: ReactNode;
}

export function RowList({ label, keys, as = "grid", size = "list", still = false, room = false, wash = false, className = "", children, ...rest }: RowListProps) {
  const box = useRef<HTMLDivElement>(null);
  const current = useListState(keys, (s) => s.current);
  const picking = useListState(keys, (s) => s.picked.size > 0);
  const count = useListState(keys, () => keys.drawn.order.length);
  // Read as it is drawn; the options of a list say this once and keep to it.
  const pickable = keys.options.pickable === true;
  const context = useRef<ListContext>({ keys, as });
  if (context.current.keys !== keys || context.current.as !== as) context.current = { keys, as };
  // Rows that were moved or sorted find their places; those under a group that folds are simply there.
  const { rows } = keys.options;
  const folds = useMemo(() => (typeof rows[0] === "string" ? "" : (rows as readonly ListGroup[]).map((group) => (group.folded ? "-" : "+")).join("")), [rows]);
  const folded = useNow(folds) !== folds;
  useFlip(box, rows, still || folded);
  // After every drawing: a row's button that had the focus may have gone with its row.
  useLayoutEffect(() => {
    keys.keepFocus();
  });

  useEffect(() => {
    const el = box.current;
    const goOn = (event: Event) => {
      const id = (event.target as HTMLElement).closest<HTMLElement>("[data-row]")?.dataset.row;
      if (id !== undefined) keys.goTo(id);
    };
    el?.addEventListener(ROW_OPENED, goOn);
    return () => el?.removeEventListener(ROW_OPENED, goOn);
  }, [keys]);

  /** The row an event happened in, and whether it was in the row's own part (not a button in it). */
  const rowOf = (target: EventTarget): { id: string; own: boolean; check: boolean } | null => {
    const el = target as HTMLElement;
    const row = el.closest?.<HTMLElement>("[data-row]");
    if (!row || !box.current?.contains(row)) return null;
    const control = el.closest(OWN);
    return { id: row.dataset.row!, own: !control || !row.contains(control), check: el.closest("[data-pick]") !== null };
  };
  const open = (event: MouseEvent) => {
    const row = rowOf(event.target);
    // A row's own button: its row has the keys from here on.
    if (row && !row.own) keys.stand(row.id);
    if (!row?.own || event.defaultPrevented) return;
    if (event.button === 0 && row.check) return keys.pick(row.id, event.shiftKey);
    // Shift+click opens in the side stack, as everywhere, until something is picked: then it picks up to there.
    if (event.button === 0 && event.shiftKey && keys.state.picked.size > 0) return keys.pick(row.id, true);
    if (keys.shape.heads.has(row.id)) return;
    keys.open(row.id, event);
  };

  return (
    <RowListContext.Provider value={context.current}>
      <div
        {...rest}
        ref={(el) => {
          box.current = el;
          keys.el = el;
        }}
        id={keys.uid}
        role={as}
        aria-label={label}
        aria-multiselectable={pickable && as !== "listbox" ? true : undefined}
        aria-rowcount={as === "grid" ? count || undefined : undefined}
        aria-activedescendant={current !== null ? keys.domId(current) : undefined}
        tabIndex={as === "listbox" ? -1 : 0}
        data-list-keys=""
        data-picking={picking || undefined}
        data-room={room || undefined}
        data-wash={wash || undefined}
        className={`ui-list is-${size} ${className}`}
        onFocus={(event) => {
          rest.onFocus?.(event);
          keys.focused = true;
          // Reached with Tab: the keys start on a row, and it shows.
          if (event.target !== event.currentTarget || !event.target.matches(":focus-visible")) return;
          keys.byKeys(true);
          if (keys.state.current === null) keys.press({ type: "go", to: "first" });
        }}
        onBlur={(event) => {
          rest.onBlur?.(event);
          if (!event.currentTarget.contains(event.relatedTarget)) keys.focused = false;
        }}
        onClick={(event) => {
          rest.onClick?.(event);
          open(event);
        }}
        onAuxClick={(event) => {
          if (event.button !== 1) return;
          // After opening: a click whose default was prevented opens nothing.
          open(event);
          event.preventDefault();
        }}
        onContextMenu={(event) => {
          const { onMenu } = keys.options;
          if (!onMenu) return;
          // The menu key has no row under it: the current one, at its left.
          const hit = rowOf(event.target)?.id;
          const id = hit ?? keys.state.current;
          if (id === null || (keys.shape.heads.has(id) && !keys.options.headMenus)) return;
          event.preventDefault();
          const at = hit ? null : document.getElementById(keys.domId(id))?.getBoundingClientRect();
          keys.goTo(id, false);
          onMenu(id, at ? { x: at.left + 24, y: at.bottom } : { x: event.clientX, y: event.clientY });
        }}
        onPointerDown={(event) => {
          keys.byKeys(false);
          const row = keys.options.prefetch ? rowOf(event.target) : null;
          if (row?.own && !row.check) keys.prefetcher.now(row.id);
        }}
        onPointerMove={(event: PointerEvent) => {
          // A list that scrolls under a still pointer sends moves of nothing.
          if (event.movementX !== 0 || event.movementY !== 0) keys.byKeys(false);
        }}
        onPointerOver={(event) => {
          if (!keys.options.prefetch || event.pointerType === "touch") return;
          const row = rowOf(event.target);
          if (row && !keys.shape.heads.has(row.id)) keys.prefetcher.rest(row.id);
          else keys.prefetcher.leave();
        }}
        onPointerLeave={() => keys.prefetcher.leave()}
      >
        {children}
      </div>
    </RowListContext.Provider>
  );
}
