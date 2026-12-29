import { type JSX, type ReactNode, useRef } from "react";

import { usePassage } from "./usePassage.ts";

/** A part at the left of the slide (the strip, the drawer) that comes in from the left and goes back to it: all the way from the `edge` it stands
 * at, or from a little to the side where something else stands there. */
export function Beside({ open, edge = false, children }: { open: boolean; edge?: boolean; children: ReactNode }): JSX.Element | null {
  const node = useRef<HTMLDivElement>(null);
  const { drawn, going } = usePassage(node, open ? true : null, edge ? "-100% 0" : "-16px 0");
  // Where it stood: on its way out it takes no room, and stays there. Read while drawing, before the page changes.
  const left = useRef(0);
  if (!going && node.current) left.current = node.current.offsetLeft;
  if (!drawn) return null;
  return (
    <div ref={node} className={going ? "ks-beside is-going" : "ks-beside"} inert={going} style={going ? { left: left.current } : undefined}>
      {children}
    </div>
  );
}
