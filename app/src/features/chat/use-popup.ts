// The pop-up chat's frame: its corner and size, how it is dragged to another
// corner, and how it grows out of the AI button and folds back into it. While
// dragged it follows the pointer; let go, it glides to the nearest corner.
// Opening and folding are one transition between two states, so either can
// turn round half-way.

import { useCallback, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type HTMLAttributes, type PointerEvent, type RefObject } from "react";
import { flushSync } from "react-dom";

import { atOnce } from "../../lib/at-once";
import { motionMs } from "../../lib/motion";
import { holdWhile } from "../browser/occlusion";
import { cornerAt, edgesOf, GAP, keepPlace, limitsIn, readPlace, SHEET_BELOW, sizeIn, type Area, type Corner, type PopupPlace } from "./popup-place";

/** Moved less than this, a press on the header is a press. */
const DRAG_FROM = 5;
const GLIDE_MS = 200;

export interface Popup {
  place: PopupPlace;
  size: { width: number; height: number };
  area: Area;
  button: boolean;
  /** In a very narrow window it has the whole width and stays where it is. */
  canMove: boolean;
  /** To another corner, without dragging. */
  moveTo(corner: Corner): void;
  style: CSSProperties;
  grip: HTMLAttributes<HTMLElement>;
  /** A new size, while its edge is dragged. */
  resize(next: PopupPlace): void;
  /** The size to keep, once the edge is let go. */
  keep(next: PopupPlace): void;
}

/** The size of the area the chat stands in, kept up to date. */
function useArea(el: RefObject<HTMLElement | null>, on: boolean): Area {
  const [area, setArea] = useState<Area>(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useLayoutEffect(() => {
    const parent = el.current?.parentElement;
    if (!on || !parent) return;
    const read = () => {
      const [width, height] = [parent.clientWidth || window.innerWidth, parent.clientHeight || window.innerHeight];
      setArea((was) => (was.width === width && was.height === height ? was : { width, height }));
    };
    read();
    window.addEventListener("resize", read);
    const watch = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(atOnce(read));
    watch?.observe(parent);
    return () => {
      window.removeEventListener("resize", read);
      watch?.disconnect();
    };
  }, [el, on]);
  return area;
}

export function usePopup(el: RefObject<HTMLElement | null>, { on, closing, button }: { on: boolean; closing: boolean; button: boolean }): Popup {
  const area = useArea(el, on);
  const [place, setPlace] = useState(readPlace);
  const canMove = area.width >= SHEET_BELOW;
  const size = useMemo(() => (canMove ? sizeIn(place, area, button) : { width: area.width, height: Math.min(place.height, limitsIn(area, "br", false).maxHeight) }), [place, area, button, canMove]);

  /** Whether it was a column a moment ago: it is open already then, and does not grow out of the button. */
  const column = useRef(false);
  // Out of the button and back into it: `data-shown` is the open state, and the CSS goes between the two.
  useLayoutEffect(() => {
    const box = el.current;
    if (!box || !on) {
      column.current = Boolean(box) && !closing;
      return;
    }
    // Before anything is measured, or the folded state would be drawn after all.
    if (column.current && !closing) box.dataset.shown = "";
    column.current = false;
    const mark = document.querySelector<HTMLElement>(".kasten-ai-button")?.getBoundingClientRect();
    const parent = box.parentElement?.getBoundingClientRect();
    // Offsets are where it stands without its transform.
    if (mark?.width && parent) box.style.transformOrigin = `${mark.left + mark.width / 2 - parent.left - box.offsetLeft}px ${mark.top + mark.height / 2 - parent.top - box.offsetTop}px`;
    else box.style.transformOrigin = "";
    if (closing) return;
    // The folded state has to be drawn once before there is a way from it.
    void box.offsetWidth;
    box.dataset.shown = "";
    // Out of sight it is folded again, so that the next opening starts there.
    return () => void delete box.dataset.shown;
  }, [el, on, closing]);

  const latest = useRef({ place, area });
  latest.current = { place, area };

  /** Stands at `next` from now on, and gets there from where it was. */
  const glide = useCallback(
    (before: DOMRect, next: PopupPlace) => {
      flushSync(() => setPlace(next));
      keepPlace(next);
      const box = el.current;
      const ms = motionMs(GLIDE_MS);
      if (!box || !ms || typeof box.animate !== "function") return;
      const after = box.getBoundingClientRect();
      box.animate([{ translate: `${before.left - after.left}px ${before.top - after.top}px` }, { translate: "0 0" }], { duration: ms, easing: "cubic-bezier(0.2, 0, 0, 1)" });
    },
    [el],
  );
  const moveTo = useCallback(
    (corner: Corner) => {
      if (el.current) glide(el.current.getBoundingClientRect(), { ...latest.current.place, corner });
    },
    [el, glide],
  );

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const box = el.current;
      const pressed = event.target as Element;
      if (!box || event.button !== 0 || !event.isPrimary || pressed.closest('input, textarea, select, [role="dialog"], [role="menu"]')) return;
      const from = { x: event.clientX, y: event.clientY, id: event.pointerId };
      let dragging = false;
      const move = (e: globalThis.PointerEvent) => {
        if (e.pointerId !== from.id) return;
        const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
        if (!dragging) {
          if (Math.hypot(dx, dy) < DRAG_FROM) return;
          dragging = true;
          box.dataset.dragging = "";
          holdWhile("chat-popup");
        }
        box.style.translate = `${dx}px ${dy}px`;
      };
      const end = (e: globalThis.PointerEvent) => {
        if (e.pointerId !== from.id) return;
        stop();
        if (!dragging) return;
        // The press that moved it does not also press what it began on.
        const swallow = (click: MouseEvent) => {
          click.preventDefault();
          click.stopPropagation();
        };
        window.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", swallow, true), 0);
        const before = box.getBoundingClientRect();
        const { place: was, area: now } = latest.current;
        const origin = box.parentElement!.getBoundingClientRect();
        const corner = e.type === "pointercancel" ? was.corner : cornerAt(before.left + before.width / 2 - origin.left, before.top + before.height / 2 - origin.top, now);
        delete box.dataset.dragging;
        box.style.translate = "";
        glide(before, { ...was, corner });
      };
      const stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", end);
        window.removeEventListener("pointercancel", end);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
      window.addEventListener("pointercancel", end);
    },
    [el, glide],
  );

  const { top, bottom } = edgesOf(place.corner, button);
  const style: CSSProperties = canMove
    ? {
        width: size.width,
        height: size.height,
        ...(place.corner.startsWith("b") ? { bottom } : { top }),
        ...(place.corner.endsWith("r") ? { right: GAP } : { left: GAP }),
      }
    : { width: "100%", height: size.height, bottom: 0, left: 0 };
  return {
    place,
    size,
    area,
    button,
    canMove,
    moveTo,
    style,
    grip: { onPointerDown },
    resize: setPlace,
    keep: (next) => {
      setPlace(next);
      keepPlace(next);
    },
  };
}
