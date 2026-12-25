import { useLayoutEffect, type RefObject } from "react";

/** Room kept to the window's edge. */
const EDGE = 8;

/** Moves the popup around `part` to the left when a narrow window would cut its right side off. */
export function useKeepInside(part: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const box = part.current?.closest<HTMLElement>(".kasten-popup");
    if (!box) return;
    // As it is laid out: it is still growing into view.
    const left = box.offsetParent?.getBoundingClientRect().left ?? 0;
    const over = left + box.offsetLeft + box.offsetWidth - (window.innerWidth - EDGE);
    if (over > 0) box.style.marginLeft = `${-Math.ceil(over)}px`;
  }, [part]);
}
