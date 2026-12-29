import { type RefObject, useLayoutEffect } from "react";

import { editorOf, focusHome, focusIsLost } from "../focus/home.ts";

/** For a view that stands in the slide's place (the grid, the outline): when it goes and the focus went with it, the slide has the keys. */
export function useLeaveView(view: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const root = editorOf(view.current);
    return () => {
      // The slide is on the page only after this view is off it. In a tab that is just hidden nothing can take the focus, and nothing does.
      requestAnimationFrame(() => {
        if (root?.isConnected && focusIsLost()) focusHome(root);
      });
    };
  }, [view]);
}
