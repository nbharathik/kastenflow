// A LaTeX document in a narrow pane: the text or the PDF, one at a time, and
// the files over them when asked for. What counts is the width of the pane the
// document is in, not the window's.

import { type RefObject, useLayoutEffect, useState } from "react";
import { create } from "zustand";

import { usePaneId } from "../../features/workspace/pane-context";

/** Under this width the text and the PDF no longer fit side by side. */
export const NARROW = 760;

export type Side = "text" | "pdf";

/** What each pane showed last, while the window is open. */
const useSides = create<Record<string, Side>>()(() => ({}));

/** Whether `box` is narrow. While it has no size (its tab is hidden) the last answer stands. */
export function useNarrow(box: RefObject<HTMLElement | null>): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const { width } = el.getBoundingClientRect();
      if (width > 0) setNarrow(width < NARROW);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [box]);
  return narrow;
}

/** What the pane this is in shows when it is narrow, and how to change it. */
export function useSide(): [Side, (side: Side) => void] {
  const pane = usePaneId();
  const side = useSides((s) => s[pane] ?? "text");
  return [side, (next) => useSides.setState({ [pane]: next })];
}
