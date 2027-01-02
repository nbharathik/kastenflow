import { type RefObject, useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";

/**
 * The width and height of an element, kept up to date as it is resized. A new size is told of before the window is painted, and what it
 * changes is drawn there and then, so no picture shows the old size in the new room.
 */
export function useElementSize(ref: RefObject<Element | null>): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => setSize((now) => (now.w === element.clientWidth && now.h === element.clientHeight ? now : { w: element.clientWidth, h: element.clientHeight }));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(() => flushSync(read));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [ref]);
  return size;
}
