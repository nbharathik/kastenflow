// The frame of a side peek at a project: over the view at hand, with the look
// of the page peek (shell/peek): no press closes it, and closed it slides out.
// It takes the focus as it opens, or, where it follows a list, leaves it there.

import "../../../shell/peek/peek.css";
import "./overview-panel.css";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { useLeaveGhost } from "../../../lib/presence";
import { openLayer } from "../../../ui/layers";
import { focusMovedOn, placeOf, returnTo } from "../../../ui/place";
import { SideEdge } from "../../../ui/SideEdge";
import { boxOf } from "../../browser/bounds";
import { useOccludes } from "../../browser/occlusion";
import { usePeek } from "../../peek/store";

/** How long it slides out (the slow step, as in peek.css). */
const LEAVE_MS = 200;

interface Props {
  /** Its name for screen readers. */
  label: string;
  onClose(): void;
  /** It shows what a list is on: it takes no focus. */
  follows?: boolean;
  /** What stands in its bar. */
  bar: ReactNode;
  children: ReactNode;
}

export function SideFrame({ label, onClose, follows = false, bar, children }: Props) {
  const side = useRef<HTMLElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  }, [onClose]);
  useLeaveGhost(side, LEAVE_MS, true);
  // A web page's native window would sit over it.
  useOccludes(true, () => (side.current ? boxOf(side.current.getBoundingClientRect()) : null));

  // The focus moves in as it opens, and back to where it was as it closes.
  useEffect(() => {
    if (follows) return;
    const root = side.current;
    const back = placeOf(document.activeElement);
    root?.focus({ preventScroll: true });
    return () => {
      if (!focusMovedOn(root)) returnTo(back);
    };
  }, [follows]);

  useEffect(() => {
    const layer = openLayer();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && layer.isTop()) close.current();
    };
    // A page peek takes its place: there is never one over the other.
    const stop = usePeek.subscribe((now) => now.peek !== null && close.current());
    document.addEventListener("keydown", onKey);
    return () => {
      layer.close();
      stop();
      document.removeEventListener("keydown", onKey);
    };
  }, [follows]);

  return createPortal(
    <aside ref={side} tabIndex={-1} data-follows={follows || undefined} className="kasten-peek-side kasten-projpanel-side" role={follows ? "complementary" : "dialog"} aria-label={label}>
      <header className="kasten-peek-head">{bar}</header>
      <div className="kasten-projpanel kasten-projpanel-scroll">{children}</div>
      <SideEdge of={follows ? "project-beside" : "project"} label="Resize the project" edge="left" min={360} max={1200} rest={follows ? 640 : 280} />
    </aside>,
    document.body,
  );
}
