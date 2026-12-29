// How far the AI button moves up so that it covers nothing: a bar over a
// list's picked rows, what stands at the foot of the graph, or the box of a
// page's own AI panel with its Send button. Anything else
// that stands in the window's lower right corner says so with `data-corner-bar`,
// and one that comes or goes by itself with `cornerChanged`. The bar for picked
// rows sends the same event (ui/PickBar.tsx).

import { useEffect, useState } from "react";

import { useWorkspace } from "../workspace/store";
import { APART, BUTTON as SIZE, GAP as EDGE } from "./popup-place";

/** Not the copy of a bar that is fading out: its place is free. */
const IN_THE_CORNER = ".ui-pickbar:not([data-ghost]), .kasten-graph-foot > *, .kasten-ai-panels .kasten-chat-composer, [data-corner-bar]";
export const CORNER_CHANGED = "kasten-corner";

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** Something came into the lower right corner, or left it, without a press or a key. */
export const cornerChanged = (): void => void window.dispatchEvent(new Event(CORNER_CHANGED));

/** How far up the button goes when these boxes stand in an area that ends at `right` and `bottom`. */
export function liftOver(boxes: readonly Box[], right: number, bottom: number): number {
  const at = { left: right - EDGE - SIZE, right: right - EDGE, top: bottom - EDGE - SIZE, bottom: bottom - EDGE };
  const under = boxes.filter((b) => b.right > b.left && b.right > at.left - APART && b.left < at.right + APART && b.bottom > at.top - APART && b.top < at.bottom + EDGE);
  return under.length ? Math.max(0, Math.round(bottom - EDGE - Math.min(...under.map((b) => b.top)) + APART)) : 0;
}

export function useButtonSpot(on: boolean): number {
  const [up, setUp] = useState(0);
  const layout = useWorkspace((s) => s.layout);
  useEffect(() => {
    if (!on) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const corner = document.querySelector(".kasten-ai-corner");
      const area = corner?.parentElement?.getBoundingClientRect();
      if (!corner || !area) return;
      // Beside the AI panels the button is not at the area's edge.
      const right = corner.getBoundingClientRect().right + EDGE;
      setUp(liftOver([...document.querySelectorAll(IN_THE_CORNER)].map((el) => el.getBoundingClientRect()), right, area.bottom));
    };
    const soon = () => (frame ||= requestAnimationFrame(measure));
    soon();
    // A bar comes and goes with what is picked, by a press or a key.
    const later = () => setTimeout(soon, 0);
    // Letters written in a page bring no bar, and on a long page every look costs a frame.
    const afterKey = ({ target, key }: KeyboardEvent) => {
      const writes = key.length === 1 || key === "Backspace" || key === "Delete";
      if (!(writes && target instanceof HTMLElement && target.isContentEditable)) later();
    };
    window.addEventListener("resize", soon);
    // The box of a panel takes the keyboard once it is there, and the panes are wider again when the panel goes.
    document.addEventListener("focusin", soon);
    const sizes = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(soon);
    for (const pane of document.querySelectorAll(".kasten-pane")) sizes?.observe(pane);
    window.addEventListener(CORNER_CHANGED, soon);
    window.addEventListener("click", later);
    window.addEventListener("keyup", afterKey);
    return () => {
      cancelAnimationFrame(frame);
      sizes?.disconnect();
      document.removeEventListener("focusin", soon);
      window.removeEventListener("resize", soon);
      window.removeEventListener(CORNER_CHANGED, soon);
      window.removeEventListener("click", later);
      window.removeEventListener("keyup", afterKey);
    };
  }, [on, layout]);
  return on ? up : 0;
}
