// The side peek: a column beside the view, which makes room for it and stays
// alive. A press on another row shows that page here at once; a press on empty
// space, Escape, or leaving the view closes it. Its left edge is dragged to
// make it wider or narrower.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";

import { boxOf } from "../../features/browser/bounds";
import { useOccludes } from "../../features/browser/occlusion";
import { usePeek, type Peek } from "../../features/peek/store";
import { fitPeek, PEEK_WIDTH, usePeekWidth, type Fit } from "../../features/peek/width";
import { isStepButton } from "../../features/workspace/step";
import { useWorkspace } from "../../features/workspace/store";
import { currentTab, samePlace } from "../../features/workspace/tabs";
import { useFollowKeys } from "./follow-keys";
import { growPeek } from "./grow";
import { backToRow, useOpenRow } from "./open-row";
import { PeekBar } from "./PeekBar";
import { PeekBody } from "./PeekBody";
import { useNeighboursReady, usePeekTitle } from "./use-peek";

/** What a press in the view behind may be for: anything here keeps the peek open. */
const LIVE =
  'a, button, input, textarea, select, label, summary, canvas, [contenteditable="true"], [data-opens], [data-row], [draggable="true"], [role="row"], [role="menuitem"], [role="tab"], [role="treeitem"], [role="separator"], .kasten-board, .ks-editor, .ProseMirror';

/** Whether a press landed on nothing: not on a row, a button, a text, nor on a scrollbar. */
function onNothing(event: PointerEvent): boolean {
  const target = event.target as Element | null;
  if (!target?.closest?.("[data-peek-closes]") || target.closest(LIVE)) return false;
  const box = target.getBoundingClientRect();
  return !(target.clientWidth > 0 && event.clientX > box.left + target.clientWidth) && !(target.clientHeight > 0 && event.clientY > box.top + target.clientHeight);
}

/** The peek belongs to the tab it was opened over: it closes when that one shows something else, or is no longer in front. */
function useLeavesWithView(row: string | null): void {
  useEffect(() => {
    const tab = currentTab(useWorkspace.getState().layout);
    return useWorkspace.subscribe((state, before) => {
      if (state.layout === before.layout || usePeek.getState().growing) return;
      const now = state.layout.panes.flatMap((pane) => pane.tabs.filter((t) => t.id === pane.active)).find((t) => t.id === tab.id);
      if (!now || !samePlace(now.place, tab.place)) usePeek.getState().close();
    });
  }, [row]);
}

export function SidePeek({ peek, state, growing }: { peek: Peek; state: "open" | "closing"; growing: boolean }) {
  const row = usePeek((s) => s.row);
  const el = useRef<HTMLElement>(null);
  const width = usePeekWidth((s) => s.width);
  // Known before the first drawing, so that it comes as wide as it stays.
  const [room, setRoom] = useState(() => document.querySelector("[data-peek-room]")?.clientWidth ?? 0);
  const fit = fitPeek(width, room);
  const { away, onScroll } = usePeekTitle(peek.path);
  useOpenRow(state === "open" ? row : null);
  useNeighboursReady(peek.path);
  useLeavesWithView(row);
  useFollowKeys();
  // Over a browser tab's page it would be hidden behind it (a center peek is a Modal, which steps it aside).
  useOccludes(true, () => (el.current ? boxOf(el.current.getBoundingClientRect()) : null));

  // The room both have: the view's and the peek's together.
  useLayoutEffect(() => {
    const both = el.current?.parentElement;
    if (!both) return;
    setRoom(both.clientWidth);
    if (typeof ResizeObserver !== "function") return;
    const watch = new ResizeObserver(() => setRoom(both.clientWidth));
    watch.observe(both);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    // Menus and pickers the page opens float outside the views, so using those keeps it open.
    // A press that is itself a step (the toolbar's, the mouse's) closes it as its step.
    const onDown = (event: PointerEvent) => {
      if (isStepButton(event.button) || (event.target as Element | null)?.closest?.("[data-steps]")) return;
      if (onNothing(event)) usePeek.getState().close();
    };
    // On the window: a list, a menu or the editor has Escape first.
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector('[aria-modal="true"]')) usePeek.getState().close();
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  // Closed: the list it was opened from has the keyboard again.
  const from = useRef(row);
  if (state === "open") from.current = row;
  useEffect(() => {
    if (state !== "closing") return;
    if (el.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    backToRow(from.current);
  }, [state]);

  return (
    <aside
      ref={el}
      className="kasten-peek-side is-beside"
      role="dialog"
      aria-label="Page peek"
      data-state={state}
      data-over={fit.over || undefined}
      data-growing={growing || undefined}
      inert={state === "closing" ? true : undefined}
      style={{ width: fit.width }}
      onKeyDown={(event) => {
        // In the text Ctrl+Enter ticks a to-do; anywhere else it is the full page.
        if (event.key !== "Enter" || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.defaultPrevented) return;
        event.preventDefault();
        void growPeek();
      }}
    >
      <Edge fit={fit} room={room} />
      <PeekBar peek={peek} titleAway={away} />
      <PeekBody path={peek.path} onScroll={onScroll} />
    </aside>
  );
}

/** The left edge: dragged (Escape puts the width back), moved with the arrow keys, or pressed twice for the usual width. */
function Edge({ fit, room }: { fit: Fit; room: number }) {
  const [dragging, setDragging] = useState(false);
  const { set } = usePeekWidth.getState();
  const quiet = useRef(() => {});
  // The peek may go away under the pointer.
  useEffect(() => () => quiet.current(), []);
  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const { pointerId, clientX, currentTarget } = event;
    currentTarget.setPointerCapture?.(pointerId);
    setDragging(true);
    document.body.classList.add("kasten-resizing");
    let last = fit.width;
    const { width: wanted } = usePeekWidth.getState();
    const move = (e: PointerEvent) => {
      last = fit.width + clientX - e.clientX;
      set(last);
    };
    const cancel = () => {
      last = wanted;
      end();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // The peek stays open.
      e.preventDefault();
      e.stopPropagation();
      cancel();
    };
    quiet.current = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      document.body.classList.remove("kasten-resizing");
    };
    const end = () => {
      quiet.current();
      setDragging(false);
      set(last, true);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  };
  const onKeyDown = (event: ReactKeyboardEvent) => {
    const step = event.shiftKey ? 48 : 16;
    const next = { ArrowLeft: fit.width + step, ArrowRight: fit.width - step, Home: PEEK_WIDTH.min, End: PEEK_WIDTH.max }[event.key];
    if (next === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    set(next, true);
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the peek"
      aria-valuemin={PEEK_WIDTH.min}
      aria-valuemax={Math.max(PEEK_WIDTH.min, Math.min(PEEK_WIDTH.max, room || PEEK_WIDTH.max))}
      aria-valuenow={fit.width}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      className={`kasten-peek-edge${dragging ? " is-dragging" : ""}`}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={() => set(PEEK_WIDTH.initial, true)}
    />
  );
}
