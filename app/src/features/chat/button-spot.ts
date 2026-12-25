// How far the AI button moves up so that it covers nothing: a bar over a
// list's picked rows, or what stands at the foot of the graph. Anything else
// that stands in the window's lower right corner says so with `data-corner-bar`.

import { useEffect, useState } from "react";

import { useWorkspace } from "../workspace/store";

const IN_THE_CORNER = ".ui-pickbar, .kasten-graph-foot > *, [data-corner-bar]";
const SIZE = 40;
const EDGE = 16;
const APART = 8;

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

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
    window.addEventListener("resize", soon);
    window.addEventListener("click", later);
    window.addEventListener("keyup", later);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", soon);
      window.removeEventListener("click", later);
      window.removeEventListener("keyup", later);
    };
  }, [on, layout]);
  return on ? up : 0;
}
