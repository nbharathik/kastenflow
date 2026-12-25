// The last rehearsal of a deck, for the pace of the talk. It is read when the view comes up and again after a run was kept.

import type { Deck } from "@kasten-slides/wasm";
import { useEffect, useMemo, useState } from "react";

import { type RehearsalRecord, lastRunFor, revisionOf } from "./rehearsal.ts";
import type { RehearsalStore } from "./rehearsal-store.ts";

export function useLastRun(deck: Deck, store: RehearsalStore | undefined, saved: boolean): RehearsalRecord | undefined {
  const [runs, setRuns] = useState<readonly RehearsalRecord[]>([]);
  useEffect(() => {
    let live = true;
    void store?.list(deck.id).then(
      (found) => {
        // None before and none now is no change, so nothing is drawn for it.
        if (live) setRuns((now) => (now.length === 0 && found.length === 0 ? now : found));
      },
      // Without them the talk is paced by its notes.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [store, deck.id, saved]);
  return useMemo(() => (runs.length === 0 ? undefined : lastRunFor(runs, revisionOf(deck))), [runs, deck]);
}
