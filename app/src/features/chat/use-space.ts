// The room the chat dock and the panes share: the width of the area they sit in, less the side stack and the AI panels, kept up
// to date. The window's width where nothing is measured (a test).

import { type RefObject, useLayoutEffect, useRef, useState } from "react";

import { atOnce } from "../../lib/at-once";

/** What sits in the area beside the panes and takes room from them: each is watched, because it changes size without the area doing so. */
const SIDE_PARTS = [".kasten-stack", ".kasten-ai-panels"];

/**
 * The room, and a way to measure it again at once (for a change the watching cannot see: the panes being hidden or shown, which
 * takes the side parts' widths with it). `shown` says the dock is on the page to be measured from.
 */
export function useSpace(dock: RefObject<HTMLElement | null>, shown: boolean): { space: number; remeasure: () => void } {
  const [space, setSpace] = useState(() => window.innerWidth);
  // The panels' last width: while the dock takes the area they are hidden and measure nothing, which must not give their room back.
  const panelsWide = useRef(0);
  const again = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    const parent = dock.current?.parentElement;
    const watched = new Set<Element>();
    const watch =
      parent && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(atOnce(() => measure()))
        : null;
    // The stack and the panels are new elements each time they open: each one that is there is watched for its own resizes.
    const follow = () => {
      if (!parent || !watch) return;
      for (const selector of SIDE_PARTS) {
        const part = parent.querySelector(selector);
        if (part && !watched.has(part)) {
          watched.add(part);
          watch.observe(part);
        }
      }
    };
    function measure() {
      follow();
      const whole = parent?.clientWidth || window.innerWidth;
      const stack = parent?.querySelector<HTMLElement>(".kasten-stack")?.offsetWidth ?? 0;
      const panels = parent?.querySelector<HTMLElement>(".kasten-ai-panels");
      if (panels?.offsetWidth) panelsWide.current = panels.offsetWidth;
      else if (!panels) panelsWide.current = 0;
      setSpace(whole - stack - panelsWide.current);
    }
    again.current = measure;
    measure();
    window.addEventListener("resize", measure);
    if (parent) watch?.observe(parent);
    // Panels opening or closing change the room without changing the area.
    const kids = parent && typeof MutationObserver !== "undefined" ? new MutationObserver(atOnce(measure)) : null;
    if (parent) kids?.observe(parent, { childList: true });
    return () => {
      again.current = () => {};
      window.removeEventListener("resize", measure);
      watch?.disconnect();
      kids?.disconnect();
    };
  }, [dock, shown]);
  return { space, remeasure: () => again.current() };
}
