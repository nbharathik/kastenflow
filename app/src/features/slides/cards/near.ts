// Whether a card is near what its list shows, so that its deck is read and its slide drawn before it is scrolled to.

import { type RefObject, useEffect, useState } from "react";

/** How far outside the list's scroller a card counts as near: a few lines of cards. */
const MARGIN = "700px 0px";

/** True while the element is inside its scroller or a little above or below it; everywhere, where the window cannot tell. */
export function useNear(target: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    const element = target.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    // The margin is laid round the root, and what a scroller cuts off is out of sight for any root outside it: so the scroller is the root.
    const root = element.closest("[data-scroll-root], [data-scroll-rows]");
    const watcher = new IntersectionObserver((entries) => setNear(entries[entries.length - 1]?.isIntersecting ?? false), { root, rootMargin: MARGIN });
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [target]);
  return near;
}
