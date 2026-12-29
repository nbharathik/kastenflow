// The part of the slide that is shown larger in the show's window: the slide on the screen is drawn at twice its size round the place, inside
// its own frame, and a drag with the mouse or a finger moves the rest into view. It also keeps where the pointer was, for the key.

import { type RefObject, useEffect, useSyncExternalStore } from "react";

import type { InkStore } from "./ink/store.ts";
import { dragged, magnifiedStyle } from "./magnify.ts";
import type { OverStore } from "./show-over.ts";

const SLIDE = ".reveal .slides section.present:not(.stack) > .ks-show-slide";

/** Where a pointer is on the slide's frame, as shares of its width and height; null outside of it. */
function placeIn(frame: DOMRect, x: number, y: number): { x: number; y: number } | null {
  const at = { x: (x - frame.left) / frame.width, y: (y - frame.top) / frame.height };
  return at.x >= 0 && at.x <= 1 && at.y >= 0 && at.y <= 1 ? at : null;
}

export function useLarger(stage: RefObject<HTMLElement | null>, over: OverStore, ink: InkStore, slide: string | undefined): void {
  const { larger } = useSyncExternalStore(over.subscribe, over.getSnapshot);
  const at = larger !== null && larger.slide === slide ? larger : null;

  useEffect(() => {
    const drawn = stage.current?.querySelector<HTMLElement>(SLIDE);
    const section = drawn?.parentElement;
    if (!at || !drawn || !section) return;
    const { transform, transformOrigin } = magnifiedStyle(at);
    drawn.style.transform = String(transform);
    drawn.style.transformOrigin = String(transformOrigin);
    section.classList.add("ks-show-larger");
    return () => {
      drawn.style.transform = "";
      // The frame stays until the slide is whole again.
      setTimeout(() => {
        if (drawn.style.transform !== "") return;
        drawn.style.transformOrigin = "";
        section.classList.remove("ks-show-larger");
      }, 200);
    };
  }, [stage, at]);

  useEffect(() => {
    const root = stage.current;
    if (!root || slide === undefined) return;
    let held: { x: number; y: number; from: NonNullable<typeof at>; moved: boolean } | null = null;
    const frame = (): DOMRect | undefined => root.querySelector(SLIDE)?.parentElement?.getBoundingClientRect();
    const down = (event: PointerEvent): void => {
      const now = over.getSnapshot().larger;
      if (!now || event.button !== 0 || ink.getSnapshot().tool !== null || !(event.target instanceof Element) || !event.target.closest(".reveal .slides")) return;
      held = { x: event.clientX, y: event.clientY, from: now, moved: false };
    };
    const move = (event: PointerEvent): void => {
      const box = frame();
      if (!box || box.width === 0) return;
      const place = placeIn(box, event.clientX, event.clientY);
      if (place) over.pointAt({ slide, ...place });
      if (!held) return;
      const [dx, dy] = [event.clientX - held.x, event.clientY - held.y];
      held.moved ||= Math.hypot(dx, dy) > 4;
      if (held.moved) over.setLarger(dragged(held.from, dx / box.width, dy / box.height));
    };
    const up = (event: PointerEvent): void => {
      const moved = held?.moved === true;
      held = null;
      // The click that ends a drag is not a click on the slide.
      if (moved && event.type === "pointerup") root.addEventListener("click", (click) => click.stopPropagation(), { capture: true, once: true });
    };
    root.addEventListener("pointerdown", down);
    root.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [stage, over, ink, slide]);
}
