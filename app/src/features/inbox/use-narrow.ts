import { useLayoutEffect, useState, type RefObject } from "react";

import { atOnce } from "../../lib/at-once";

/** Whether the box is narrower than `least` pixels. A box that is not laid out (a hidden tab) keeps the last answer. */
export function useNarrow(box: RefObject<HTMLElement | null>, least: number): boolean {
  const [narrow, setNarrow] = useState(false);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => el.clientWidth > 0 && setNarrow(el.clientWidth < least);
    measure();
    const watch = new ResizeObserver(atOnce(measure));
    watch.observe(el);
    return () => watch.disconnect();
  }, [box, least]);
  return narrow;
}
