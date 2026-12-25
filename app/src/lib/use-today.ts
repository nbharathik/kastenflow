// "Today" for a view that stays open past midnight. `useToday` is the local
// day (YYYY-MM-DD) and moves on by itself: a timer is set for the next
// midnight, and the day is looked at again when the window gets focus or
// becomes visible (a sleeping laptop misses timers). `useClock` is the clock, for
// things said in minutes ("in 12 min").

import { useEffect, useState } from "react";

import { dayFrom } from "./dates";
import { startInterval } from "./use-interval";
import { onWake } from "./wake";

/** Milliseconds until the next local midnight (at least one second, so a timer never spins). */
export function msToMidnight(now: Date = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return Math.max(1000, next.getTime() - now.getTime());
}

/** Tells `see` the day now, and whenever it may have changed; returns how to stop. */
function watchDay(see: (day: string) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    clearTimeout(timer);
    // A little past midnight, so the clock has certainly turned.
    timer = setTimeout(look, msToMidnight() + 50);
    see(dayFrom(0));
  };
  const onVisible = () => {
    if (document.visibilityState !== "hidden") look();
  };
  look();
  window.addEventListener("focus", look);
  document.addEventListener("visibilitychange", onVisible);
  // A sleep or a clock change: the timer set for midnight may be hours off.
  const stopWake = onWake(look);
  return () => {
    stopWake();
    clearTimeout(timer);
    window.removeEventListener("focus", look);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

export function useToday(): string {
  const [day, setDay] = useState(() => dayFrom(0));
  useEffect(() => {
    const stop = watchDay(setDay);
    return () => stop();
  }, []);
  return day;
}

const waiting = new Set<() => void>();
let stopWaiting: (() => void) | null = null;

/** Calls `run` when another day begins, for what is drawn without React: one watch however many wait. Returns how to stop. */
export function onNewDay(run: () => void): () => void {
  waiting.add(run);
  if (!stopWaiting) {
    let was = dayFrom(0);
    stopWaiting = watchDay((day) => {
      if (day === was) return;
      was = day;
      for (const each of [...waiting]) each();
    });
  }
  return () => {
    waiting.delete(run);
    if (waiting.size > 0) return;
    stopWaiting?.();
    stopWaiting = null;
  };
}

/** What `read` says of the clock (a part of the day, the minute), looked at every `ms`: drawn again only when it says something else. */
export function useClock<T extends string | number>(read: (now: Date) => T, ms = 30_000): T {
  const [said, setSaid] = useState(() => read(new Date()));
  useEffect(() => {
    const stop = startInterval(() => setSaid(read(new Date())), ms);
    return () => stop();
  }, [read, ms]);
  return said;
}

/** Minutes since local midnight. */
export const minutesSinceMidnight = (now: Date): number => now.getHours() * 60 + now.getMinutes();
