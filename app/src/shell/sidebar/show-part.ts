// What was just turned on or moved in "Customize sidebar" comes into view in
// the sidebar beside it, which may be scrolled to somewhere else.

import { useLayoutEffect, type RefObject } from "react";
import { create } from "zustand";

import { scrollMotion } from "../../lib/motion";

/** As much of a section as has to be seen: its header and the first rows. */
const ENOUGH = 140;

/** The section or the view to show, by its id. */
const useAsked = create<{ id: string | null }>()(() => ({ id: null }));

/** Shows a section or a view in the sidebar, right after the change that put it there. */
export const showPart = (id: string): void => useAsked.setState({ id });

/** How far a box scrolls so that enough of a part in it is seen: not at all where it is. */
export function scrollFor(box: { top: number; bottom: number }, part: { top: number; bottom: number }): number {
  const over = part.top - box.top;
  const under = Math.min(part.bottom, part.top + ENOUGH) - box.bottom;
  return over < 0 ? over : Math.max(0, Math.min(under, over));
}

/** Scrolls to what was asked for, once the sidebar has drawn the change. */
export function useShowPart(nav: RefObject<HTMLElement | null>): void {
  const id = useAsked((s) => s.id);
  useLayoutEffect(() => {
    if (id === null) return;
    // An empty section is not drawn, and is not waited for.
    useAsked.setState({ id: null });
    const part = nav.current?.querySelector(`[data-section="${id}"], .side-views [data-view="${id}"]`);
    const box = part?.closest(".side-scroll, .side-views");
    if (!part || !box) return;
    const top = scrollFor(box.getBoundingClientRect(), part.getBoundingClientRect());
    if (top !== 0) box.scrollBy({ top, behavior: scrollMotion() });
  }, [nav, id]);
}
