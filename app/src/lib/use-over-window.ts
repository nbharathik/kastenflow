// What is shown over the whole window from inside a pane (a deck in full screen, a board or a page that is presented). A pane contains its
// layout for its container queries, which would make it the frame of a fixed box in it and clip it, so for as long the pane is told to let go
// of that. The mark is set here and not looked for by a rule (`:has`): a rule on the pane is asked again for everything that changes in it.

import { useLayoutEffect, type RefObject } from "react";

export function useOverWindow(ref: RefObject<HTMLElement | null>, on: boolean): void {
  useLayoutEffect(() => {
    const pane = on ? ref.current?.closest(".kasten-pane") : null;
    if (!pane) return;
    pane.setAttribute("data-over-window", "");
    return () => pane.removeAttribute("data-over-window");
  }, [ref, on]);
}
