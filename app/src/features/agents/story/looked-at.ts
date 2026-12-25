// Which of an agent's changes the person kept, having looked at them: they fold
// away in its story. It is about this person at this computer, so it stays in
// this browser's storage and never goes into the vault or its history.

import { create } from "zustand";

const KEY = "kasten.agents.looked-at";
/** The most changes remembered for a vault, and vaults remembered. */
export const MOST_CHANGES = 800;
export const MOST_VAULTS = 12;

type Looked = Record<string, readonly string[]>;

/** Takes only what is sound of what was stored. */
export function readLooked(raw: string | null): Looked {
  try {
    const value: unknown = JSON.parse(raw ?? "{}");
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).flatMap(([vault, keys]) => (Array.isArray(keys) ? [[vault, keys.filter((k) => typeof k === "string").slice(-MOST_CHANGES)]] : [])));
  } catch {
    return {};
  }
}

const stored = (): Looked => {
  try {
    return readLooked(localStorage.getItem(KEY));
  } catch {
    return {};
  }
};

interface LookedState {
  vaults: Looked;
  /** Keeps these changes (`changeKey`), or lets them show again. */
  set(vault: string, keys: readonly string[], looked: boolean): void;
}

export const useLookedAt = create<LookedState>()((set) => ({
  vaults: stored(),
  set(vault, keys, looked) {
    // Read again first: another window may have kept some since.
    const { [vault]: had = [], ...rest } = stored();
    const others = had.filter((key) => !keys.includes(key));
    const next = looked ? [...others, ...keys].slice(-MOST_CHANGES) : others;
    // The vault used last is the last one, so the oldest goes first.
    const vaults = Object.fromEntries([...Object.entries(rest).slice(-(MOST_VAULTS - 1)), [vault, next]]);
    set({ vaults });
    try {
      localStorage.setItem(KEY, JSON.stringify(vaults));
    } catch {
      // Not remembered: they show again in the next window.
    }
  },
}));
