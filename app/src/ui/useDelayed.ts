// A placeholder that never flashes: it comes only once a wait is long enough
// to notice, and then stays long enough to be seen.

import { useEffect, useRef, useState } from "react";

/** A wait shorter than this shows nothing. */
export const DELAY_MS = 200;
/** A placeholder that has come stays at least this long. */
export const LEAST_MS = 300;

/** Whether to show the placeholder for `waiting`: true from `after` ms into the wait, and then for `least` ms even if the wait ends sooner. */
export function useDelayed(waiting: boolean, after = DELAY_MS, least = LEAST_MS): boolean {
  const [shown, setShown] = useState(waiting && after <= 0);
  const since = useRef(performance.now());
  useEffect(() => {
    if (waiting === shown) return;
    if (waiting && after <= 0) {
      since.current = performance.now();
      setShown(true);
      return;
    }
    const left = waiting ? after : Math.max(0, since.current + least - performance.now());
    const timer = setTimeout(() => {
      since.current = performance.now();
      setShown(waiting);
    }, left);
    return () => clearTimeout(timer);
  }, [waiting, shown, after, least]);
  return shown;
}
