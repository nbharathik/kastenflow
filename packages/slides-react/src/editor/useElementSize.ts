import { type RefObject, useLayoutEffect, useState } from "react";

/**
 * The width and height of an element, kept up to date as it is resized. `beside` is what the caller knows of the things that take room
 * from it: when that changes the size is read again before anything is painted, so no picture shows the old size in the new room.
 */
export function useElementSize(ref: RefObject<Element | null>, beside?: unknown): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => setSize((now) => (now.w === element.clientWidth && now.h === element.clientHeight ? now : { w: element.clientWidth, h: element.clientHeight }));
    read();
    if (typeof ResizeObserver === "undefined") return;
    const watcher = new ResizeObserver(read);
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [ref, beside]);
  return size;
}
