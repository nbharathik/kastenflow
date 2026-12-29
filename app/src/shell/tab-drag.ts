// Dragging a tab: a copy of it follows the pointer exactly while the others
// make room for it where it would land, in its own row or another pane's; at
// a pane's right edge it would become a pane of its own. The tabs move only
// by `translate` while the drag goes on, so nothing is drawn again; the
// layout changes once, as it is let go, to just what is then on the screen.

import type { PointerEvent } from "react";
import { flushSync } from "react-dom";
import { create } from "zustand";

import { holdWhile } from "../features/browser/occlusion";
import { useWorkspace } from "../features/workspace/store";
import { motionMs } from "../lib/motion";

/** The pane at whose right edge a tab dropped now would open as a pane of its own. */
export const useTabDrop = create<{ pane: string | null }>()(() => ({ pane: null }));

/** A press becomes a drag once it has moved this far. */
const START = 4;
/** This far above or below a row of tabs still counts as in it. */
const NEAR = 24;
/** A pane's right edge, where a tab becomes a pane. */
const EDGE = 96;
/** Near the ends of a row that has more tabs than it shows, it scrolls by itself. */
const SCROLL_EDGE = 28;
const SCROLL_STEP = 9;
const SETTLE_MS = 140;
const GAP = 2;

export interface Slot {
  left: number;
  width: number;
  pinned: boolean;
}

/** Where the tabs of a row stand with none missing, and a place left free at `at` for one `width` wide. */
export function placesFor(tabs: readonly Slot[], width: number, at: number | null): number[] {
  let x = tabs[0]?.left ?? 0;
  return tabs.map((tab, i) => {
    if (i === at) x += width + GAP;
    const left = x;
    x += tab.width + GAP;
    return left;
  });
}

/** Which place in a row of `tabs` is nearest to a tab whose left edge is at `left`. Pinned tabs stay before the others. */
export function slotNear(tabs: readonly Slot[], left: number, pinned: boolean): number {
  const pins = tabs.filter((t) => t.pinned).length;
  const [from, to] = pinned ? [0, pins] : [pins, tabs.length];
  let best = from;
  let nearest = Infinity;
  let x = tabs[0]?.left ?? 0;
  for (let i = 0; i <= to; i++) {
    const far = Math.abs(x - left);
    if (i >= from && far < nearest) [best, nearest] = [i, far];
    if (i < tabs.length) x += tabs[i]!.width + GAP;
  }
  return best;
}

interface Row {
  pane: string;
  box: HTMLElement;
  list: HTMLElement;
  /** Its tabs but the dragged one, `left` as measured in what scrolls. */
  tabs: (Slot & { el: HTMLElement; base: number })[];
}

type Target = { row: Row; at: number } | { split: string } | null;

/** Set while the layout takes the shape the drag has already shown: the row then has nothing to glide. */
let settling = false;
export const isSettling = (): boolean => settling;

const tabEl = (id: string) => document.querySelector<HTMLElement>(`.kasten-tab[data-tab="${CSS.escape(id)}"]`);

/** A press on a tab, which may become a drag. */
export function pressTab(event: PointerEvent<HTMLElement>, paneId: string, tabId: string): void {
  if (event.button !== 0 || event.pointerType === "touch") return;
  const { clientX: fromX, clientY: fromY, pointerId } = event;
  let drag: Drag | null = null;
  const move = (e: globalThis.PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    if (!drag && Math.hypot(e.clientX - fromX, e.clientY - fromY) >= START) drag = begin(paneId, tabId, fromX, fromY);
    drag?.move(e.clientX, e.clientY);
  };
  const stop = (keep: boolean) => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", key, true);
    drag?.end(keep);
    drag = null;
  };
  const up = (e: globalThis.PointerEvent) => e.pointerId === pointerId && stop(true);
  const cancel = () => stop(false);
  const key = (e: KeyboardEvent) => {
    if (!drag || e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    stop(false);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", key, true);
}

interface Drag {
  move(x: number, y: number): void;
  end(keep: boolean): void;
}

function begin(paneId: string, tabId: string, fromX: number, fromY: number): Drag | null {
  const lifted = tabEl(tabId);
  if (!lifted) return null;
  const start = lifted.getBoundingClientRect();
  const pinned = lifted.dataset.pinned !== undefined;
  const rows: Row[] = [...document.querySelectorAll<HTMLElement>(".kasten-tabs[data-pane]")].map((box) => {
    const list = box.querySelector<HTMLElement>('[role="tablist"]')!;
    const tabs = [...list.querySelectorAll<HTMLElement>(".kasten-tab")]
      .filter((el) => el !== lifted)
      .map((el) => {
        const at = el.getBoundingClientRect();
        return { el, base: at.left + list.scrollLeft, left: at.left + list.scrollLeft, width: at.width, pinned: el.dataset.pinned !== undefined };
      });
    return { pane: box.dataset.pane!, box, list, tabs };
  });
  const own = rows.find((row) => row.pane === paneId)!;
  const siblings = [...own.list.querySelectorAll<HTMLElement>(".kasten-tab")];
  const homeAt = siblings.indexOf(lifted);
  // The others close up behind it: the row begins where its first tab stood.
  if (own.tabs[0] && homeAt === 0) own.tabs[0].left = start.left + own.list.scrollLeft;

  const copy = lifted.cloneNode(true) as HTMLElement;
  copy.classList.add("is-carried");
  copy.removeAttribute("data-tab");
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, { left: `${start.left}px`, top: `${start.top}px`, width: `${start.width}px` });
  document.body.append(copy);
  lifted.dataset.lifted = "";
  document.body.classList.add("kasten-tab-dragging");
  // A browser tab's native view would take the pointer from the panes under it.
  holdWhile("tab-drag");

  let target: Target = { row: own, at: homeAt };
  let point = { x: fromX, y: fromY };
  let frame = 0;

  const rowAt = (x: number, y: number) =>
    rows.find(({ box }) => {
      const at = box.getBoundingClientRect();
      return x >= at.left && x <= at.right && y >= at.top - NEAR && y <= at.bottom + NEAR;
    });

  const show = () => {
    const { x, y } = point;
    const over = rowAt(x, y);
    const left = start.left + x - fromX;
    copy.style.translate = `${x - fromX}px ${over ? over.box.getBoundingClientRect().top + (start.top - own.box.getBoundingClientRect().top) - start.top : y - fromY}px`;
    if (over) target = { row: over, at: slotNear(over.tabs.length > 0 ? over.tabs : [], left + over.list.scrollLeft, pinned) };
    else {
      const body = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-scroll-root]");
      const pane = body && x > body.getBoundingClientRect().right - EDGE ? body.closest<HTMLElement>("[data-pane-id]")?.dataset.paneId : undefined;
      target = pane ? { split: pane } : null;
    }
    const split = target && "split" in target ? target.split : null;
    if (useTabDrop.getState().pane !== split) useTabDrop.setState({ pane: split });
    for (const row of rows) {
      const at = target && "row" in target ? (target.row === row ? target.at : null) : row === own && !target ? homeAt : null;
      // Another pane's row grows by the tab's width, so that its last tabs stay in sight.
      if (row !== own) row.list.style.paddingRight = at === null ? "" : `${start.width + GAP}px`;
      placesFor(row.tabs, start.width, at).forEach((place, i) => {
        const tab = row.tabs[i]!;
        tab.el.style.translate = Math.abs(place - tab.base) < 0.5 ? "" : `${place - tab.base}px`;
      });
    }
  };
  const scroll = () => {
    frame = requestAnimationFrame(scroll);
    const list = rowAt(point.x, point.y)?.list;
    if (!list || list.scrollWidth <= list.clientWidth) return;
    const at = list.getBoundingClientRect();
    const by = point.x < at.left + SCROLL_EDGE ? -SCROLL_STEP : point.x > at.right - SCROLL_EDGE ? SCROLL_STEP : 0;
    const was = list.scrollLeft;
    if (by) list.scrollLeft += by;
    if (list.scrollLeft !== was) show();
  };
  frame = requestAnimationFrame(scroll);

  return {
    move(x, y) {
      point = { x, y };
      show();
    },
    end(keep) {
      cancelAnimationFrame(frame);
      document.body.classList.remove("kasten-tab-dragging");
      useTabDrop.setState({ pane: null });
      settling = true;
      flushSync(() => {
        for (const row of rows) {
          row.list.style.paddingRight = "";
          for (const tab of row.tabs) tab.el.style.translate = "";
        }
        const ws = useWorkspace.getState();
        if (!keep || !target) return;
        if ("split" in target) ws.splitTab(paneId, tabId, target.split);
        else if (target.row !== own || target.at !== homeAt) ws.moveTab(paneId, tabId, target.row.pane, target.at);
      });
      settling = false;
      // The copy glides the last bit to where the tab now stands, then is that tab.
      delete lifted.dataset.lifted;
      const now = tabEl(tabId);
      const ms = motionMs(SETTLE_MS);
      if (!now || ms === 0 || typeof copy.animate !== "function") return copy.remove();
      now.dataset.lifted = "";
      const to = now.getBoundingClientRect();
      const done = () => {
        copy.remove();
        delete now.dataset.lifted;
      };
      const glide = copy.animate([{ translate: copy.style.translate }, { translate: `${to.left - start.left}px ${to.top - start.top}px` }], { duration: ms, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards" });
      glide.onfinish = done;
      glide.oncancel = done;
    },
  };
}
