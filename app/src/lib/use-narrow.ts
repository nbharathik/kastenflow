// Whether an element is narrower than `limit` pixels, kept current as it is
// resized. Where the browser cannot watch sizes (a test), it is never narrow.
// A layout with more than two forms asks once for each width.

import { useLayoutEffect, useState, type RefObject } from "react";

import { atOnce } from "./at-once";

export function useNarrow(ref: RefObject<HTMLElement | null>, limit = 640): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    // Before the first paint: a narrow one never shows its wide layout.
    if (el.clientWidth > 0) setNarrow(el.clientWidth < limit);
    const watch = new ResizeObserver(atOnce(([entry]) => setNarrow((entry?.contentRect.width ?? limit) < limit)));
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref, limit]);
  return narrow;
}
