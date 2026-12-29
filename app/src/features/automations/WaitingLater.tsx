// The line about waiting results, fetched and read in a quiet moment: what
// shows it starts no slower for it.

import { lazy, Suspense, useEffect, useState } from "react";

const Waiting = lazy(() => import("./Waiting").then((m) => ({ default: m.Waiting })));

/** Room for the window's own start first. */
const QUIET_MS = 1500;

/** That start is over: from then on the line comes with what it stands in, and nothing moves for it later. */
let started = false;

export function WaitingLater() {
  const [quiet, setQuiet] = useState(started);
  useEffect(() => {
    if (started) return;
    const go = () => {
      started = true;
      setQuiet(true);
    };
    if (typeof window.requestIdleCallback === "function") {
      let idle = 0;
      const timer = setTimeout(() => (idle = window.requestIdleCallback(go, { timeout: 4000 })), QUIET_MS);
      return () => {
        clearTimeout(timer);
        window.cancelIdleCallback(idle);
      };
    }
    const timer = setTimeout(go, QUIET_MS);
    return () => clearTimeout(timer);
  }, []);
  return quiet ? (
    <Suspense fallback={null}>
      <Waiting />
    </Suspense>
  ) : null;
}
