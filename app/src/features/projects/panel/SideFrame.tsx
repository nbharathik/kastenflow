// The frame of a side peek at a project: over the view at hand, with the look
// of the page peek (shell/peek). It holds the focus while it is open, or,
// where it follows a list, leaves the focus and the presses to the list.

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
import { isStepButton } from "../../workspace/step";

/** It slides out in this long, as the page peek does. */
const EXIT_MS = 140;

interface Props {
  /** Its name for screen readers. */
  label: string;
  onClose(): void;
  /** It shows what a list is on: it takes no focus, and presses in the list leave it open. */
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
  useLeaveGhost(side, EXIT_MS, true);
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
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      // A press that is itself a step back or forward goes through the pages under it.
      if (follows || isStepButton(event.button) || target?.closest?.("[data-steps]")) return;
      if (target?.closest?.("[data-peek-closes]")) close.current();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && layer.isTop()) close.current();
    };
    // A page peek takes its place: there is never one over the other.
    const stop = usePeek.subscribe((now) => now.peek !== null && close.current());
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      layer.close();
      stop();
      document.removeEventListener("pointerdown", onDown, true);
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
