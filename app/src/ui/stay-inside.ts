// Where a small panel goes that belongs to a spot in something that scrolls (a
// highlight on a page, words just selected): under the spot, or over it near
// the bottom, moved sideways where it would be cut off, and always inside the
// pane. It follows as the pane scrolls or changes its size.

import { useLayoutEffect, useRef, type RefObject } from "react";

import { EDGE } from "../shell/menu-place";

/** A box in window pixels. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface InsideSpot {
  left: number;
  top: number;
  maxHeight: number;
  /** The spot itself is out of view. */
  out: boolean;
}

/** Room between the spot and the panel. */
const GAP = 8;

/** The place for a panel of `size` at `anchor`, inside `view`. */
export function placeInside(anchor: Box, size: Pick<Box, "width" | "height">, view: Box): InsideSpot {
  const [right, bottom] = [view.left + view.width, view.top + view.height];
  const maxHeight = Math.max(0, view.height - 2 * EDGE);
  const height = Math.min(size.height, maxHeight);
  const within = (at: number, from: number, to: number) => Math.max(from, Math.min(at, to));
  const left = within(anchor.left + anchor.width / 2 - size.width / 2, view.left + EDGE, right - EDGE - size.width);
  const under = anchor.top + anchor.height + GAP;
  const over = anchor.top - GAP - height;
  const fitsUnder = under + height <= bottom - EDGE;
  const fitsOver = over >= view.top + EDGE;
  const more = bottom - under >= anchor.top - view.top;
  const top = within(fitsUnder || (!fitsOver && more) ? under : over, view.top + EDGE, bottom - EDGE - height);
  const out = anchor.top + anchor.height < view.top || anchor.top > bottom || anchor.left + anchor.width < view.left || anchor.left > right;
  return { left, top, maxHeight, out };
}

/** What can be seen of the pane: without its scroll bars and what the window cuts off. */
function viewOf(bounds: HTMLElement | null): Box {
  const [width, height] = [window.innerWidth, window.innerHeight];
  if (!bounds?.isConnected) return { left: 0, top: 0, width, height };
  const box = bounds.getBoundingClientRect();
  const left = Math.max(0, box.left + bounds.clientLeft);
  const top = Math.max(0, box.top + bounds.clientTop);
  return { left, top, width: Math.min(width, box.left + bounds.clientLeft + bounds.clientWidth) - left, height: Math.min(height, box.top + bounds.clientTop + bounds.clientHeight) - top };
}

/** Where the spot is: a box as it was when the panel opened, which then moves with the pane's content, or a way to ask each time (null: it is gone). */
export type Anchor = Box | (() => Box | null);

/** Keeps `el` (`position: fixed`) at its anchor, inside `bounds`, until the function given back is called. `onOut` is called once
 * when the anchor has left the view; without it the panel only steps out of sight until the anchor is back. */
export function stayInside(el: HTMLElement, anchor: Anchor, bounds: HTMLElement | null, onOut?: () => void): () => void {
  const first = viewOf(bounds);
  const { left, top, width, height } = typeof anchor === "function" ? { left: 0, top: 0, width: 0, height: 0 } : anchor;
  // As it is in the pane's content, so that it can be found again after a scroll.
  const then = { x: left - first.left + (bounds?.scrollLeft ?? 0), y: top - first.top + (bounds?.scrollTop ?? 0), wide: bounds?.scrollWidth || 1, tall: bounds?.scrollHeight || 1 };
  const spot = (view: Box): Box | null => {
    if (typeof anchor === "function") return anchor();
    if (!bounds) return anchor;
    // Content that is fitted to the pane's width grows and shrinks with it.
    const [sx, sy] = [bounds.scrollWidth / then.wide || 1, bounds.scrollHeight / then.tall || 1];
    return { left: view.left - bounds.scrollLeft + then.x * sx, top: view.top - bounds.scrollTop + then.y * sy, width: width * sx, height: height * sy };
  };
  let told = false;
  const place = () => {
    const view = viewOf(bounds);
    const at = spot(view);
    el.style.maxWidth = `${Math.max(0, view.width - 2 * EDGE)}px`;
    const next = at && placeInside(at, { width: el.offsetWidth, height: el.offsetHeight }, view);
    if (!next || next.out) {
      if (!onOut) el.style.visibility = "hidden";
      else if (!told) {
        told = true;
        onOut();
      }
      return;
    }
    el.style.visibility = "";
    el.style.setProperty("--inside-height", `${next.maxHeight}px`);
    // A box around it may be what `fixed` counts from.
    Object.assign(el.style, { left: "0px", top: "0px" });
    const from = el.getBoundingClientRect();
    Object.assign(el.style, { left: `${Math.round(next.left - from.left)}px`, top: `${Math.round(next.top - from.top)}px` });
  };
  const scrolled = (event: Event) => {
    // Its own scrolling (a long comment) moves nothing.
    if (!(event.target instanceof Node && el.contains(event.target))) place();
  };
  place();
  window.addEventListener("scroll", scrolled, { capture: true, passive: true });
  window.addEventListener("resize", place);
  const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
  sizes?.observe(el);
  if (bounds) sizes?.observe(bounds);
  return () => {
    window.removeEventListener("scroll", scrolled, true);
    window.removeEventListener("resize", place);
    sizes?.disconnect();
  };
}

/** `stayInside` for a component's panel. A box with other numbers is a new place. */
export function useStayInside(panel: RefObject<HTMLElement | null>, anchor: Anchor, bounds: HTMLElement | null, onOut?: () => void): void {
  const latest = useRef({ anchor, onOut });
  latest.current = { anchor, onOut };
  const at = typeof anchor === "function" ? "" : `${anchor.left} ${anchor.top} ${anchor.width} ${anchor.height}`;
  const leaves = onOut !== undefined;
  useLayoutEffect(() => {
    if (!panel.current) return;
    const { anchor: now } = latest.current;
    const ask: Anchor = typeof now === "function" ? () => (latest.current.anchor as () => Box | null)() : now;
    return stayInside(panel.current, ask, bounds, leaves ? () => latest.current.onOut?.() : undefined);
  }, [panel, bounds, at, leaves]);
}
