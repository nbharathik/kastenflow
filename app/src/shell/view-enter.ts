// A view fades in as a pane moves to it, so the change reads as one step
// rather than a flash. The first view of a pane shows at once, a tab shown
// again after being kept ready shows at once (it was never gone), typing
// never triggers it, and it takes no time while motion is off. The view
// itself fades: a transition of the whole window (`startViewTransition`)
// takes a picture first and keeps the pointer from the page while it runs,
// so the change came late and the next click was lost.

import { useLayoutEffect, useRef, type RefObject } from "react";

import { steppingWay } from "../features/workspace/step";
import { motionMs } from "../lib/motion";

/** How long the fade takes, in milliseconds. */
export const VIEW_FADE_MS = 90;
/** What it starts from: a view that is there whole is never empty first. */
export const VIEW_FADE_FROM = 0.6;

/** Back comes in from the left and Forward from the right, by this little. */
const STEP_PX = 8;

/** Fades `element` in when `place` changes. `fadeOnMount` also fades a view mounted after the pane was already showing something (a newly opened tab). */
export function useViewEnter(element: RefObject<HTMLElement | null>, place: string, fadeOnMount = false): void {
  const last = useRef<string | null>(null);
  useLayoutEffect(() => {
    const first = last.current === null;
    // Shown again after being hidden, with nothing new in it.
    if (last.current === place) return;
    last.current = place;
    if (first && !fadeOnMount) return;
    const el = element.current;
    const ms = motionMs(VIEW_FADE_MS);
    if (!el || ms === 0 || typeof el.animate !== "function") return;
    const way = steppingWay();
    const from = way && { translate: `${way === "back" ? -STEP_PX : STEP_PX}px 0` };
    const fade = el.animate([{ opacity: VIEW_FADE_FROM, ...from }, { opacity: 1, ...(from && { translate: "0 0" }) }], { duration: from ? motionMs(140) : ms, easing: "cubic-bezier(0.2, 0, 0, 1)" });
    return () => fade.cancel();
    // fadeOnMount only matters at the first run.
  }, [element, place]);
}
