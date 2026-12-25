// Dragging things in a row or a column into another order: the one held
// follows the pointer, the others make room, and it lands where the gap is.
// The parts are marked `data-reorder`, in order. Escape lets go without a
// change. A finger scrolls the row, so it holds a part for a moment first.
// Whoever uses it offers Alt with an arrow key for the same.

import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

import { nudge, SLOP, swallowClick } from "../../../ui/pointer-drag";

/** How long a finger rests on a part before it is held. */
export const HOLD_MS = 250;

/** Where the part at `from`, with its middle now at `middle`, stands among the others. */
export function placeAt(boxes: readonly { start: number; size: number }[], from: number, middle: number): number {
  return boxes.filter((box, i) => i !== from && box.start + box.size / 2 < middle).length;
}

export function useReorder<E extends HTMLElement>(axis: "x" | "y", onMove: (from: number, to: number) => void): { list: RefObject<E | null>; onPointerDown(event: ReactPointerEvent<HTMLElement>): void } {
  const list = useRef<E>(null);
  const byFinger = useRef(false);
  // There before the finger comes down: only then can a touch be kept from scrolling.
  useEffect(() => {
    const el = list.current;
    const keep = (event: TouchEvent) => byFinger.current && event.cancelable && event.preventDefault();
    el?.addEventListener("touchmove", keep, { passive: false });
    return () => el?.removeEventListener("touchmove", keep);
  });
  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    const root = list.current;
    const held = (event.target as Element).closest<HTMLElement>("[data-reorder]");
    if (event.button !== 0 || !root || !held || (event.target as Element).closest("input")) return;
    const parts = [...root.querySelectorAll<HTMLElement>("[data-reorder]")];
    const from = parts.indexOf(held);
    if (from < 0 || parts.length < 2) return;
    const at = (e: { clientX: number; clientY: number }) => (axis === "x" ? e.clientX : e.clientY);
    const scrolled = () => (axis === "x" ? root.scrollLeft : root.scrollTop);
    const began = at(event);
    const beganScroll = scrolled();
    let boxes: { start: number; size: number }[] | null = null;
    let to = from;
    const touch = event.pointerType === "touch";
    const lift = () => {
      byFinger.current = true;
      held.dataset.held = "";
    };
    const timer = touch ? setTimeout(lift, HOLD_MS) : undefined;

    const move = (e: PointerEvent) => {
      if (!boxes && Math.abs(at(e) - began) < SLOP) return;
      // Moved before it was held: the finger scrolls.
      if (touch && !byFinger.current) return cancel();
      if (!boxes) {
        boxes = parts.map((part) => {
          const box = part.getBoundingClientRect();
          return axis === "x" ? { start: box.left, size: box.width } : { start: box.top, size: box.height };
        });
        root.dataset.reordering = "";
        held.dataset.held = "";
      }
      nudge(root, axis, at(e));
      const by = at(e) - began + scrolled() - beganScroll;
      const own = boxes[from]!;
      to = placeAt(boxes, from, own.start + own.size / 2 + by);
      const room = parts.length > 1 ? Math.abs(boxes[from === 0 ? 1 : from]!.start - boxes[from === 0 ? 0 : from - 1]!.start) : own.size;
      parts.forEach((part, i) => {
        const shift = i === from ? by : i > from && i <= to ? -room : i < from && i >= to ? room : 0;
        part.style.transform = shift === 0 ? "" : axis === "x" ? `translateX(${shift}px)` : `translateY(${shift}px)`;
      });
    };
    const end = (keep: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", drop);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("contextmenu", onMenu, true);
      clearTimeout(timer);
      byFinger.current = false;
      delete held.dataset.held;
      if (!boxes) return;
      delete root.dataset.reordering;
      for (const part of parts) part.style.transform = "";
      swallowClick();
      if (keep && to !== from) onMove(from, to);
    };
    const drop = () => end(true);
    const cancel = () => end(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !boxes) return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
    };
    // A long press asks for the menu too: not of a part that is on its way.
    const onMenu = (e: Event) => {
      if (!boxes) return cancel();
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", drop);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", onKey, true);
    if (touch) window.addEventListener("contextmenu", onMenu, true);
  };
  return { list, onPointerDown };
}
