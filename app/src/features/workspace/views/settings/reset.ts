// Back to the usual, for a whole group of settings: each row that differs tells
// the group how it goes back, and the group's button runs them one after the
// other. What writes a file is waited for, because several rows write the same
// one; what this window keeps goes back in one step, drawn once.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Reset } from "./view";
import { useSettingsView } from "./view";

/** Tells the group that the setting `id` differs from the usual, and what brings it back: a promise when it is only stored later. */
export function useReset(id: string | undefined, label: string, modified: boolean, run: (() => unknown) | undefined): void {
  const { way } = useSettingsView();
  const latest = useRef(run);
  latest.current = run;
  const differs = Boolean(id && modified && run);
  useEffect(() => {
    if (!id || !differs) return;
    way(id, { label, run: () => latest.current?.() });
    return () => way(id, null);
  }, [id, label, differs, way]);
}

/** After a change is stored and drawn, so that the next one starts from it. */
export const drawn = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The changed settings of a group, in the order they were changed or drawn. */
export function useResets() {
  const [ways, setWays] = useState<ReadonlyMap<string, Reset>>(new Map());
  const latest = useRef(ways);
  latest.current = ways;
  const way = useCallback((id: string, reset: Reset | null) => {
    setWays((was) => {
      const next = new Map(was);
      if (reset) next.set(id, reset);
      else next.delete(id);
      return next;
    });
  }, []);
  const all = useCallback(async () => {
    for (const id of [...latest.current.keys()]) {
      const done = latest.current.get(id)?.run();
      if (!(done instanceof Promise)) continue;
      await done;
      await drawn();
    }
  }, []);
  return useMemo(() => ({ way, all, labels: [...ways.values()].map((w) => w.label) }), [way, all, ways]);
}
