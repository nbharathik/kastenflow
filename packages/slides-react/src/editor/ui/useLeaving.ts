import { type RefObject, useLayoutEffect } from "react";

import { leaveCopy } from "../motion.ts";

/** Lets what `node` holds fade out as its parent takes it away, by the copy it leaves (motion.ts): for what lies over the editor. */
export function useLeaving(node: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const drawn = node.current;
    return () => {
      if (drawn) leaveCopy(drawn, drawn.parentElement);
    };
  }, [node]);
}
