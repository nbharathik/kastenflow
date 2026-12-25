// Pages somebody said do not belong together ("Not this one"). Kept for each
// vault in this browser's storage beside its tabs: a choice of what to be
// offered, not content.

import { create } from "zustand";

import { names } from "../workspace/saved";
import { keep, kept } from "../workspace/vault-window";

/** Pairs remembered; the oldest is dropped for a new one. */
export const MOST_PAIRS = 500;

interface TurnedDown {
  /** The pairs (`pairOf`), the latest last. */
  pairs: ReadonlySet<string>;
  /** Reads what the open vault remembers. */
  load(): void;
  add(pair: string): void;
  remove(pair: string): void;
}

export const useTurnedDown = create<TurnedDown>()((set, get) => {
  /** Another window can have added to it since. Where nothing is kept yet, what is at hand counts. */
  const now = (): string[] => {
    const record = kept();
    return record ? names(record.turnedDown) : [...get().pairs];
  };
  const write = (pairs: string[]) => {
    keep({ turnedDown: pairs });
    set({ pairs: new Set(pairs) });
  };
  return {
    pairs: new Set<string>(),
    // A vault without a record yet remembers nothing: what is at hand is of the vault before it.
    load: () => set({ pairs: new Set(names(kept()?.turnedDown)) }),
    add: (pair) => write([...now().filter((one) => one !== pair), pair].slice(-MOST_PAIRS)),
    remove: (pair) => write(now().filter((one) => one !== pair)),
  };
});
