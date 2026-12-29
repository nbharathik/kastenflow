// Splitting and closing panes: the panes take their new widths at once, and
// what is in them glides from where it stood (lib/room-glide.ts). A new pane
// comes in from its right. Only `translate` and `opacity` change, so a page is
// laid out once and never on the way.

import { useLayoutEffect, useRef, type RefObject } from "react";

import { motionKind, slide } from "../lib/flip";
import { useRoomGlide } from "../lib/room-glide";

/** How far a new pane comes in from. */
const FROM = 32;

/** The panes that show; one hidden by focus mode has no place to glide from. */
const panesOf = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>(":scope > [data-pane-id]")].filter((el) => el.style.display !== "none");

/** Glides the panes in `row` whenever `order` (their ids) changes. One marked `data-glide="still"` does not move: a browser tab is a window of its own over it. */
export function usePaneGlide(row: RefObject<HTMLElement | null>, order: string): void {
  useRoomGlide(row, order);
  const known = useRef<Set<string> | null>(null);
  useLayoutEffect(() => {
    if (!row.current) return;
    const panes = panesOf(row.current);
    const before = known.current;
    known.current = new Set(panes.map((pane) => pane.dataset.paneId!));
    const how = motionKind();
    if (!before || !how) return;
    for (const pane of panes) {
      if (before.has(pane.dataset.paneId!) || pane.dataset.glide === "still") continue;
      slide(pane, how === "fade" ? [{ opacity: 0 }, { opacity: 1 }] : [{ translate: `${FROM}px 0`, opacity: 0 }, { translate: "0 0", opacity: 1 }], how);
    }
  }, [row, order]);
}
