// A value for what can wait: a panel that reads the whole page follows it once
// the typing has paused and the window is at rest, never between two keys.

import { startTransition, useEffect, useState } from "react";

import { whenIdle } from "./idle";

/** `value` as it was when it last stood still for `ms`; the first one at once. Dropped when what asks goes away. */
export function useSettled<T>(value: T, ms = 300): T {
  const [held, setHeld] = useState(() => value);
  useEffect(() => {
    if (Object.is(held, value)) return;
    let drop = () => {};
    const timer = setTimeout(() => {
      drop = whenIdle(() => startTransition(() => setHeld(() => value)), 1000);
    }, ms);
    return () => {
      clearTimeout(timer);
      drop();
    };
  }, [held, value, ms]);
  return held;
}
