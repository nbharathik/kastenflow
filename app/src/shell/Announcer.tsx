import { useCallback } from "react";

import { announceIn } from "../lib/say";

/** The window's one voice: two regions out of sight, for what waits its turn
 * and for what is said at once. `say` (lib/say.ts) writes in them. */
export function Announcer() {
  const polite = useCallback((el: HTMLElement | null) => announceIn("polite", el), []);
  const now = useCallback((el: HTMLElement | null) => announceIn("now", el), []);
  return (
    <>
      <div ref={polite} data-say="" aria-live="polite" className="sr-only" />
      <div ref={now} data-say="now" aria-live="assertive" className="sr-only" />
    </>
  );
}
