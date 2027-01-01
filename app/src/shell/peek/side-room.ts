// The room a view and what stands beside it have together: a page in the side
// peek, or the agent settings. Known before the first drawing, so that what
// opens comes as wide as it stays, and followed in the same picture after it.

import { useLayoutEffect, useState, type RefObject } from "react";

import { atOnce } from "../../lib/at-once";

export function useSideRoom(el: RefObject<HTMLElement | null>): number {
  const [room, setRoom] = useState(() => document.querySelector("[data-peek-room]")?.clientWidth ?? 0);
  useLayoutEffect(() => {
    const both = el.current?.parentElement;
    if (!both) return;
    setRoom(both.clientWidth);
    if (typeof ResizeObserver !== "function") return;
    const watch = new ResizeObserver(atOnce(() => setRoom(both.clientWidth)));
    watch.observe(both);
    return () => watch.disconnect();
  }, [el]);
  return room;
}
