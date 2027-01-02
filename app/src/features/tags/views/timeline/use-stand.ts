// Where a timeline's grid stands: it opens with one day at its place across
// the width, stays there as the notes arrive, and from the moment somebody
// moved it, it stays where it was put: through another scale, and when it
// grows to the left. Also the ways to move it: Today, a screenful back and on,
// and its empty ground carried along with the mouse.

import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent, type RefObject } from "react";

import { daysBetween } from "../../../../lib/dates";
import { scrollMotion } from "../../../../lib/motion";
import { SLOP, swallowClick } from "../../../../ui/pointer-drag";
import { dayAt, DAY_WIDTH, xOf, type Scale } from "./layout";

/** A step leaves a little of what was in view. */
const SCREEN = 0.8;
/** What has a press of its own. */
const PRESSED = "button, a, input, [role='button']";

interface Options {
  scroller: RefObject<HTMLElement | null>;
  /** What stands in front of the days at the left: the lanes' names. */
  names: RefObject<HTMLElement | null>;
  /** The grid's first day. */
  from: string;
  scale: Scale;
  /** The day it opens at, and how far across the width that day stands. */
  day: string;
  share: number;
  /** Told of the day that stands there as somebody moves the grid. */
  onSeen?(day: string): void;
}

export interface Stand {
  /** Brings a day to its place; `glide`: unless motion is off. */
  goTo(day: string, glide?: boolean): void;
  /** A screenful back (-1) or on. */
  step(way: 1 | -1): void;
  /** A press on the empty ground carries the grid along. */
  onPointerDown(event: PointerEvent<HTMLElement>): void;
}

export function useStand({ scroller, names, from, scale, day, share, onSeen }: Options): Stand {
  const room = useCallback(() => (scroller.current?.clientWidth ?? 0) - (names.current?.offsetWidth ?? 0), [scroller, names]);
  /** Where it was put from here: the scroll event that follows is no one's doing. */
  const put = useRef(Number.NaN);
  const seen = useRef<string | null>(null);

  const move = useCallback(
    (left: number, glide: boolean) => {
      const el = scroller.current;
      if (!el) return;
      if (glide && scrollMotion() === "smooth" && typeof el.scrollTo === "function") return el.scrollTo({ left, behavior: "smooth" });
      el.scrollLeft = left;
      put.current = el.scrollLeft;
    },
    [scroller],
  );
  const goTo = useCallback((to: string, glide = false) => move(Math.max(0, xOf(to, from, scale) + DAY_WIDTH[scale] / 2 - room() * share), glide), [move, room, from, scale, share]);
  const step = useCallback((way: 1 | -1) => move(Math.max(0, (scroller.current?.scrollLeft ?? 0) + way * room() * SCREEN), true), [move, room, scroller]);

  const was = useRef<{ from: string; scale: Scale } | null>(null);
  useLayoutEffect(() => {
    const before = was.current;
    was.current = { from, scale };
    const el = scroller.current;
    if (!before || before.scale !== scale || seen.current === null) goTo(seen.current ?? day);
    else if (el && before.from !== from) move(el.scrollLeft + daysBetween(from, before.from) * DAY_WIDTH[scale], false);
  }, [from, scale, day, goTo, move, scroller]);

  const latest = useRef({ from, scale, share, onSeen });
  useLayoutEffect(() => {
    latest.current = { from, scale, share, onSeen };
  });
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onScroll = () => {
      if (seen.current === null && Math.abs(el.scrollLeft - put.current) < 1) return;
      const { from, scale, share, onSeen } = latest.current;
      seen.current = dayAt(el.scrollLeft + room() * share, from, scale);
      onSeen?.(seen.current);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [scroller, room]);

  const carrying = useRef<(() => void) | null>(null);
  useEffect(() => () => carrying.current?.(), []);
  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const el = scroller.current;
      // A finger moves it by itself.
      if (!el || carrying.current || event.pointerType === "touch" || event.button !== 0 || event.ctrlKey || event.metaKey || (event.target as HTMLElement).closest(PRESSED)) return;
      const at = { x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop };
      let moved = false;
      const onMove = (e: globalThis.PointerEvent) => {
        if (e.pointerId !== event.pointerId) return;
        if ((e.buttons & 1) === 0) return stop();
        const [dx, dy] = [e.clientX - at.x, e.clientY - at.y];
        if (!moved && Math.hypot(dx, dy) < SLOP) return;
        if (!moved) {
          moved = true;
          el.setAttribute("data-panning", "");
          document.getSelection()?.removeAllRanges();
        }
        e.preventDefault();
        el.scrollLeft = at.left - dx;
        el.scrollTop = at.top - dy;
      };
      const onUp = (e: globalThis.PointerEvent) => e.pointerId === event.pointerId && stop();
      const stop = () => {
        carrying.current = null;
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        window.removeEventListener("blur", stop);
        el.removeAttribute("data-panning");
        if (moved) swallowClick();
      };
      carrying.current = stop;
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
      window.addEventListener("blur", stop);
    },
    [scroller],
  );
  return { goTo, step, onPointerDown };
}
