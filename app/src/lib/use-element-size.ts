import { useLayoutEffect, useRef, useState, type RefObject } from "react";

import { atOnce } from "./at-once";

/** An element's inner width and height, known before it is painted and kept up to date. Give the ref to the element. */
export function useElementSize<T extends HTMLElement>(): [RefObject<T | null>, { w: number; h: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => setSize((now) => (now.w === element.clientWidth && now.h === element.clientHeight ? now : { w: element.clientWidth, h: element.clientHeight }));
    read();
    const watcher = new ResizeObserver(atOnce(read));
    watcher.observe(element);
    return () => watcher.disconnect();
  }, []);
  return [ref, size];
}
