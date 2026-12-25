// The last rehearsal of a deck: when it was and how long it took. Rehearsals are kept on this computer by the deck's id; what was read is
// remembered, so that a page says it in its first frame, and read again after each show and when the window comes back into use.

import { useEffect } from "react";
import { create } from "zustand";

import { whenIdle } from "../../../lib/idle";
import type { DeckInfo } from "../../../lib/vault/types";
import { useShowsOver } from "../cards/deck-show";
import { useTalkFacts } from "./facts";

export interface LastRehearsal {
  /** When it ended, in milliseconds since 1970. */
  at: number;
  /** How long it took, in milliseconds. */
  ms: number;
}

const KEY = "kasten.slides.rehearsed";
/** Decks remembered; the one read longest ago goes first. */
const MOST = 300;

function readKept(): Map<string, LastRehearsal> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, LastRehearsal>;
    return new Map(Object.entries(kept).filter(([, run]) => Number.isFinite(run?.at) && Number.isFinite(run.ms)));
  } catch {
    return new Map();
  }
}

/** The last run by deck id, and how often the window came back into use. */
const useRuns = create<{ runs: ReadonlyMap<string, LastRehearsal>; back: number }>()(() => ({ runs: readKept(), back: 0 }));

if (typeof window !== "undefined") window.addEventListener("focus", () => useRuns.setState(({ back }) => ({ back: back + 1 })));

/** Asks for the last rehearsal of the deck with this id; null when it was never rehearsed. */
export async function lastRehearsal(deckId: string): Promise<LastRehearsal | null> {
  const { rehearsalStore } = await import("../rehearse/store");
  const run = (await rehearsalStore().list(deckId)).at(-1);
  const found = run ? { at: run.at, ms: run.totalMs } : null;
  const { runs } = useRuns.getState();
  const known = runs.get(deckId) ?? null;
  if (known?.at === found?.at && known?.ms === found?.ms) return found;
  const next = new Map(runs);
  next.delete(deckId);
  if (found) next.set(deckId, found);
  while (next.size > MOST) next.delete(next.keys().next().value!);
  useRuns.setState({ runs: next });
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(next)));
  } catch {
    // It is read again next time.
  }
  return found;
}

/** The last rehearsal of a deck for a card or a line; null when there was none. With `wanted` false (far from the window) only what is known is given. */
export function useLastRehearsal(deck: Pick<DeckInfo, "path">, wanted = true): LastRehearsal | null {
  const id = useTalkFacts((s) => s.facts.get(deck.path)?.id);
  const run = useRuns((s) => (id === undefined ? null : (s.runs.get(id) ?? null)));
  const back = useRuns((s) => s.back);
  const shows = useShowsOver((s) => s.count);
  useEffect(() => {
    if (id === undefined || !wanted) return;
    return whenIdle(() => {
      lastRehearsal(id).catch(() => {
        // What is known stays; it is asked again when the window comes back.
      });
    });
  }, [id, wanted, back, shows]);
  return run;
}

/** For tests: forgets every run and reads what is kept. */
export const resetRehearsed = (): void => useRuns.setState({ runs: readKept(), back: 0 });
