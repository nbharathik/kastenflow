// What the check of a coming talk said last, there in the first frame and looked at again after the deck or its rehearsals changed.

import { useCallback, useEffect, useState } from "react";
import { create } from "zustand";

import { whenIdle } from "../../../lib/idle";
import type { DeckInfo } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import type { LastRehearsal } from "./rehearsed";

export interface Checked {
  /** The state of the deck and its rehearsals that was looked at. */
  of: string;
  /** What was found, in words, the most pressing first. */
  found: string[];
  /** About how many minutes the talk takes; null when nothing tells. */
  takes: number | null;
  /** What the deck is, to tell whether a file made of it is still the same. */
  mark: string;
}

const KEY = "kasten.slides.checked:";
/** Talks remembered in a vault: more than are ever coming at once. */
const MOST = 40;

const useChecks = create<{ vault: string | null; checks: Readonly<Record<string, Checked>> }>()(() => ({ vault: null, checks: {} }));

function readKept(vault: string): Record<string, Checked> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY + vault) ?? "{}") as Record<string, Checked>;
    return Object.fromEntries(Object.entries(kept).filter(([, one]) => typeof one?.of === "string" && Array.isArray(one.found) && typeof one.mark === "string"));
  } catch {
    return {};
  }
}

const NONE: Readonly<Record<string, Checked>> = {};
const checksOf = (vault: string | null, state: ReturnType<typeof useChecks.getState>) => (vault === null ? NONE : state.vault === vault ? state.checks : readKept(vault));

export function keepCheck(vault: string, path: string, check: Checked): void {
  const { [path]: _, ...others } = checksOf(vault, useChecks.getState());
  const checks = Object.fromEntries([...Object.entries(others), [path, check]].slice(-MOST));
  useChecks.setState({ vault, checks });
  try {
    localStorage.setItem(KEY + vault, JSON.stringify(checks));
  } catch {
    // It is looked at again next time.
  }
}

/** What is known of the deck, and why it could not be looked at when it could not. */
export function useChecked(info: DeckInfo, run: LastRehearsal | null): { checked: Checked | null; failed: string | null; again(): void } {
  const client = useWorkspace((s) => s.client);
  const vault = client?.label ?? null;
  const state = useChecks();
  const checked = checksOf(vault, state)[info.path] ?? null;
  const of = `${info.modified}:${run?.at ?? 0}`;
  const known = checked?.of === of;
  const [failed, setFailed] = useState<{ of: string; why: string } | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (known || !client || info.problem) return;
    const stop = new AbortController();
    const drop = whenIdle(() => {
      import("./check")
        .then(({ checkDeck }) => checkDeck(client, info.path, stop.signal))
        .then(
          (found) => {
            if (stop.signal.aborted) return;
            setFailed(null);
            keepCheck(client.label, info.path, { of, ...found });
          },
          (error: unknown) => {
            if (!stop.signal.aborted) setFailed({ of, why: error instanceof Error ? error.message : String(error) });
          },
        );
    });
    return () => {
      drop();
      stop.abort();
    };
  }, [known, client, info.path, info.problem, of, tries]);
  const again = useCallback(() => {
    setFailed(null);
    setTries((n) => n + 1);
  }, []);
  return { checked, failed: !known && failed?.of === of ? failed.why : null, again };
}

/** For tests: forgets every check. */
export const resetChecked = (): void => useChecks.setState({ vault: null, checks: {} });
