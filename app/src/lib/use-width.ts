import { type RefObject, useLayoutEffect, useState } from "react";

import { atOnce } from "./at-once";

/** How wide an element is inside, in pixels, before the first paint and whenever it changes. */
export function useWidth(target: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = target.current;
    if (!element) return;
    const read = () => setWidth(element.clientWidth);
    read();
    const watcher = new ResizeObserver(atOnce(read));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [target]);
  return width;
}
