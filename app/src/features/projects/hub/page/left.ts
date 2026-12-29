// The page as it was left: what was typed in the filter, what was looked for,
// the row the keys were on and how far it was scrolled. For each vault, in
// this window's memory. (How the projects are arranged is in hub-prefs.ts.)

import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { scrollerOf } from "../../../../ui/pointer-drag";

const kept = new Map<string, unknown>();

/** As `useState`, for one vault; another vault has its own. */
export function useLeft<T>(vault: string, name: string, initial: T): [T, (value: T) => void] {
  const key = `${vault}\n${name}`;
  const [, draw] = useState(0);
  const value = kept.has(key) ? (kept.get(key) as T) : initial;
  const set = useCallback(
    (next: T) => {
      kept.set(key, next);
      draw((n) => n + 1);
    },
    [key],
  );
  return [value, set];
}

export const leftAt = <T,>(vault: string, name: string): T | undefined => kept.get(`${vault}\n${name}`) as T | undefined;
export const leave = (vault: string, name: string, value: unknown): void => void kept.set(`${vault}\n${name}`, value);
/** For tests: as in a new window. */
export const forgetLeft = (): void => kept.clear();

/** Puts the scroll back once the rows are there. What Back restores by itself is left alone. */
export function useLeftScroll(vault: string, box: RefObject<HTMLElement | null>, drawn: boolean): void {
  const at = useRef(0);
  useLayoutEffect(() => {
    const scroller = drawn && box.current ? scrollerOf(box.current) : null;
    if (!scroller) return;
    const was = leftAt<number>(vault, "scroll") ?? 0;
    if (was > 0 && scroller.scrollTop === 0) scroller.scrollTop = was;
    at.current = scroller.scrollTop;
    const heard = () => {
      at.current = scroller.scrollTop;
    };
    scroller.addEventListener("scroll", heard, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", heard);
      leave(vault, "scroll", at.current);
    };
  }, [vault, box, drawn]);
}
