// Splitting and closing panes: the panes take their new widths at once, and
// glide from where they stood to where they stand. Only `translate` and
// `opacity` change, so a page is laid out once and never on the way.

import { useLayoutEffect, useRef, type RefObject } from "react";

import { motionMs } from "../lib/motion";

const GLIDE_MS = 200;
/** How far a new pane comes in from. */
const FROM = 32;

/** The panes that show; one hidden by focus mode has no place to glide from. */
const lefts = (row: HTMLElement) => new Map([...row.querySelectorAll<HTMLElement>(":scope > [data-pane-id]")].filter((el) => el.style.display !== "none").map((el) => [el.dataset.paneId!, el.getBoundingClientRect().left]));

/** Glides the panes in `row` whenever `order` (their ids) changes. `still` names panes that must not move: a browser tab is a window of its own over them. */
export function usePaneGlide(row: RefObject<HTMLElement | null>, order: string, still: readonly string[] = []): void {
  const last = useRef<{ order: string; before: Map<string, number> | null }>({ order, before: null });
  // While drawing, the window still shows the panes as they were.
  if (last.current.order !== order) last.current = { order, before: row.current && motionMs(GLIDE_MS) > 0 ? lefts(row.current) : null };
  useLayoutEffect(() => {
    const { before } = last.current;
    last.current.before = null;
    const el = row.current;
    if (!el || !before || typeof el.animate !== "function") return;
    for (const [id, now] of lefts(el)) {
      const was = before.get(id);
      if (still.includes(id) || (was !== undefined && Math.abs(was - now) < 2)) continue;
      const frames = was === undefined ? [{ translate: `${FROM}px 0`, opacity: 0 }, { translate: "0 0", opacity: 1 }] : [{ translate: `${was - now}px 0` }, { translate: "0 0" }];
      el.querySelector<HTMLElement>(`:scope > [data-pane-id="${CSS.escape(id)}"]`)?.animate(frames, { duration: motionMs(GLIDE_MS), easing: "cubic-bezier(0.2, 0, 0, 1)" });
    }
    // `still` matters only when the panes change.
  }, [row, order]);
}
