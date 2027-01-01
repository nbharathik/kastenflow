// The top right of the window belongs to the window's own actions and buttons
// (WindowEnd.tsx), always at the same spot. The row that reaches there, the
// last pane's, leaves them their room, as much as it takes while nothing
// stands beside the panes.

import { useLayoutEffect, type RefObject } from "react";

const END = "[data-window-end]";

/** `last`: the row belongs to the pane at the right. Its style reads `--end-room`. */
export function useEndRoom(row: RefObject<HTMLElement | null>, last: boolean): void {
  useLayoutEffect(() => {
    const el = row.current;
    if (!el || !last) return;
    const set = () => {
      const end = document.querySelector(END);
      const over = end ? el.getBoundingClientRect().right - end.getBoundingClientRect().left : 0;
      el.style.setProperty("--end-room", `${Math.max(0, Math.ceil(over))}px`);
    };
    set();
    if (typeof ResizeObserver !== "function") return;
    // In the same picture as what changed it: a panel that opens, a button that comes.
    const watch = new ResizeObserver(set);
    for (const one of [el, document.querySelector("[data-window-room]"), document.querySelector(END)]) if (one) watch.observe(one);
    return () => {
      watch.disconnect();
      el.style.removeProperty("--end-room");
    };
  }, [row, last]);
}
