// "The vault changed": the core bumps its counters after every change to a
// file of the vault, whoever made it, and the window follows them
// (`features/workspace/revision.ts`). A smart page's watches re-run on that.

import { useEffect, useState } from "react";

import { useRevision } from "../workspace/revision";

/** Calls `listener` whenever any file of the vault changes (or another vault is opened); gives the way to stop. */
export function onVaultChange(listener: () => void): () => void {
  return useRevision.subscribe((state, previous) => {
    if (state.revision.epoch !== previous.revision.epoch || state.revision.all !== previous.revision.all) listener();
  });
}

/** How long the vault must be quiet before a page's code is looked at again. */
export const QUIET_MS = 400;

/** A number that goes up when the vault has changed and then been quiet for a moment. `active` false listens to nothing. */
export function useVaultQuiet(active = true): number {
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!active) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = onVaultChange(() => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => setRound((n) => n + 1), QUIET_MS);
    });
    return () => {
      if (timer !== null) clearTimeout(timer);
      stop();
    };
  }, [active]);
  return round;
}
