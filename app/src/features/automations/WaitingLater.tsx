// The line about waiting results, fetched and read in a quiet moment: what
// shows it starts no slower for it.

import { lazy, Suspense, useEffect, useState } from "react";

const Waiting = lazy(() => import("./Waiting").then((m) => ({ default: m.Waiting })));

/** Room for the window's own start first. */
const QUIET_MS = 1500;

export function WaitingLater() {
  const [quiet, setQuiet] = useState(false);
  useEffect(() => {
    if (typeof window.requestIdleCallback === "function") {
      let idle = 0;
      const timer = setTimeout(() => (idle = window.requestIdleCallback(() => setQuiet(true), { timeout: 4000 })), QUIET_MS);
      return () => {
        clearTimeout(timer);
        window.cancelIdleCallback(idle);
      };
    }
    const timer = setTimeout(() => setQuiet(true), QUIET_MS);
    return () => clearTimeout(timer);
  }, []);
  return quiet ? (
    <Suspense fallback={null}>
      <Waiting />
    </Suspense>
  ) : null;
}
