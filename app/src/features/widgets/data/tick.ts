// One clock for all the widgets in the window. Its timer runs only while
// somebody looks at it, lands on the turn of the second or the minute, rests
// while the window is hidden and is right again the moment it is shown. What
// is scrolled out of view, or in a tab that is hidden, does not listen.

import { useCallback, useEffect, useState, useSyncExternalStore, type RefObject } from "react";

import { onWake } from "../../../lib/wake";

export type TickUnit = "second" | "minute";

const MS: Record<TickUnit, number> = { second: 1000, minute: 60_000 };

const listeners: Record<TickUnit, Set<() => void>> = { second: new Set(), minute: new Set() };
let timer: ReturnType<typeof setTimeout> | null = null;
let stopWatching: (() => void) | null = null;

const hidden = () => document.visibilityState === "hidden";
const tell = () => {
  for (const unit of ["second", "minute"] as const) for (const run of [...listeners[unit]]) run();
};

function rest(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
}

/** Sets the timer for the next turn of the finest unit asked for, or none. */
function arm(): void {
  rest();
  if (hidden()) return;
  const ms = listeners.second.size > 0 ? MS.second : listeners.minute.size > 0 ? MS.minute : 0;
  if (ms === 0) return;
  timer = setTimeout(
    () => {
      arm();
      tell();
    },
    ms - (Date.now() % ms),
  );
}

function catchUp(): void {
  arm();
  if (!hidden()) tell();
}

function watch(): () => void {
  document.addEventListener("visibilitychange", catchUp);
  const stopWake = onWake(catchUp);
  return () => {
    document.removeEventListener("visibilitychange", catchUp);
    stopWake();
  };
}

function listen(unit: TickUnit, run: () => void): () => void {
  listeners[unit].add(run);
  stopWatching ??= watch();
  arm();
  return () => {
    listeners[unit].delete(run);
    arm();
    if (listeners.second.size + listeners.minute.size > 0) return;
    stopWatching?.();
    stopWatching = null;
  };
}

const NEVER = () => () => {};

/** The time now, in milliseconds, at the last turn of `unit`; drawn again at each turn while `on`. */
export function useTick(unit: TickUnit, on: boolean): number {
  const subscribe = useCallback((run: () => void) => listen(unit, run), [unit]);
  return useSyncExternalStore(on ? subscribe : NEVER, () => Math.floor(Date.now() / MS[unit]) * MS[unit]);
}

/** One watcher of what is in view, for all of them. */
let observer: IntersectionObserver | null = null;
const seen = new Map<Element, (inView: boolean) => void>();

function look(el: Element, told: (inView: boolean) => void): () => void {
  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries) seen.get(entry.target)?.(entry.isIntersecting);
  });
  seen.set(el, told);
  observer.observe(el);
  return () => {
    seen.delete(el);
    observer?.unobserve(el);
    if (seen.size > 0) return;
    observer?.disconnect();
    observer = null;
  };
}

/** Whether the element is scrolled into view; true until the browser says otherwise. */
export function useInView(ref: RefObject<Element | null>): boolean {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    return look(el, setInView);
  }, [ref]);
  return inView;
}
