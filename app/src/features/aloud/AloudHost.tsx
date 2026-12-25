// What reading aloud needs of the window from its start: to know whether this
// computer has a voice, and a place for the bar, which loads with the reading.

import { lazy, Suspense, useEffect } from "react";

import { watchLocalVoices } from "./local-voices";
import { useAloud } from "./state";

const AloudBar = lazy(() => import("./AloudBar"));

/** Asking for the voices can start the computer's speech service, so it waits until the window stands. */
const AFTER_START = 1500;

export function AloudHost() {
  const on = useAloud((s) => s.status !== "off");
  useEffect(() => {
    let stop: (() => void) | undefined;
    const timer = setTimeout(() => {
      stop = watchLocalVoices();
    }, AFTER_START);
    return () => {
      clearTimeout(timer);
      stop?.();
    };
  }, []);
  return on ? (
    <Suspense fallback={null}>
      <AloudBar />
    </Suspense>
  ) : null;
}
