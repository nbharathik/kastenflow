// Which page shows an earlier version of itself, and which one: the state by
// itself, which the workspace's store ends as a page is opened again. What
// reads it in a view is in looking.ts.

import { create } from "zustand";

import type { Entry } from "./entries";

export interface Look {
  path: string;
  entry: Entry;
  /** The history it was picked from, for the older and the newer one. */
  entries: readonly Entry[];
}

interface LookingState {
  /** By tab, or by pane for a page outside the tabs. */
  at: Readonly<Record<string, Look | undefined>>;
  /** Counts the names given and the pages restored, so that the lists read them at once. */
  named: number;
}

export const useLooking = create<LookingState>()(() => ({ at: {}, named: 0 }));

/** How far down each place was scrolled: the page behind may start again, and the layer over it with it. */
export const scrolledTo = new Map<string, number>();

export const lookAt = (place: string, look: Look): void => useLooking.setState((s) => ({ at: { ...s.at, [place]: look } }));

/** The page as it is now again. False when it was so already. */
export function stopLooking(place: string): boolean {
  scrolledTo.delete(place);
  if (!useLooking.getState().at[place]) return false;
  useLooking.setState((s) => ({ at: Object.fromEntries(Object.entries(s.at).filter(([key]) => key !== place)) }));
  return true;
}
