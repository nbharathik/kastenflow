// The removed text that fits a search, and how far history has been read. A
// late answer never takes the place of a newer one.

import { useCallback, useEffect, useState } from "react";

import { startInterval } from "../../../lib/use-interval";
import type { OldText, OldTextState } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";

/** While a word is typed, only the last of it is looked for. */
const PAUSE_MS = 150;
/** How often to look how far the reading is, while it goes on. */
const LOOK_MS = 4000;
const MOST = 30;
const NONE: OldText[] = [];

export interface OldHitsNow {
  hits: OldText[];
  state: OldTextState | null;
  error: string | null;
  again(): void;
}

export function useOldHits(query: string): OldHitsNow {
  const client = useWorkspace((s) => s.client);
  const [state, setState] = useState<OldTextState | null>(null);
  const [found, setFound] = useState<{ hits: OldText[]; error: string | null }>({ hits: NONE, error: null });
  const [turn, setTurn] = useState(0);
  const again = useCallback(() => setTurn((n) => n + 1), []);
  const asked = query.trim();
  const reading = state !== null && state.on && !state.ready;

  useEffect(() => {
    if (!client) return;
    let live = true;
    const look = () =>
      client.oldTextState().then(
        (next) => live && setState((was) => (was && JSON.stringify(was) === JSON.stringify(next) ? was : next)),
        // Without it only the line about the reading is missing; the search says its own errors.
        () => {},
      );
    void look();
    const stop = reading ? startInterval(() => void look(), LOOK_MS) : undefined;
    return () => {
      live = false;
      stop?.();
    };
  }, [client, reading]);

  const on = state?.on === true;
  // More has been read: there may be more to find.
  const read = state?.read;
  useEffect(() => {
    if (!client || !on || !asked) return setFound({ hits: NONE, error: null });
    let live = true;
    const timer = setTimeout(() => {
      client.searchOldText(asked, MOST).then(
        (hits) => live && setFound({ hits, error: null }),
        (err: unknown) => live && setFound({ hits: NONE, error: err instanceof Error ? err.message : String(err) }),
      );
    }, PAUSE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, on, asked, read, turn]);

  return { ...found, state, again };
}
