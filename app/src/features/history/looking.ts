// Which page shows an earlier version of itself, and which one. The History
// tab and the page both read it, and the page's bar walks on from there. It
// belongs to a tab: a tab that is hidden comes back as it was left, and going
// to another page ends it.

import { useEffect } from "react";
import { create } from "zustand";

import { useGone } from "../../lib/use-kept";
import { nowAt } from "../workspace/drafts";
import { usePaneId, useTabId } from "../workspace/pane-context";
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

export function stopLooking(place: string): void {
  scrolledTo.delete(place);
  if (useLooking.getState().at[place]) useLooking.setState((s) => ({ at: Object.fromEntries(Object.entries(s.at).filter(([key]) => key !== place)) }));
}

/** The history was read again: the older and the newer one are looked for in it. */
export function lookAmong(place: string, path: string, entries: readonly Entry[]): void {
  const look = useLooking.getState().at[place];
  if (!look || look.path !== path || look.entries === entries) return;
  const found = entries.find((entry) => entry.version.id === look.entry.version.id && entry.id === look.entry.id);
  lookAt(place, { ...look, entries, entry: found ?? look.entry });
}

/** Tells the lists that a version has a name now, or that there is a new one worth seeing at once. */
export const saidName = (): void => useLooking.setState((s) => ({ named: s.named + 1 }));

/** Where what this view looks at is kept. */
export function useLookPlace(): string {
  const pane = usePaneId();
  return useTabId() ?? pane;
}

/** What the page at `path` shows of its past, if it does. */
export function useLook(place: string, path: string): Look | null {
  const look = useLooking((s) => s.at[place]);
  return look && nowAt(look.path) === nowAt(path) ? look : null;
}

/** For the view that shows the page at `path`: another page, or none, ends the looking; a hidden tab does not. Null for a page that is no place of its own (a peek, a card). */
export function useLookEnds(place: string | null, path: string): void {
  useEffect(() => {
    const look = place !== null && useLooking.getState().at[place];
    if (look && nowAt(look.path) !== nowAt(path)) stopLooking(place);
  }, [place, path]);
  useGone(() => {
    // The page that took its place may have a look of its own.
    if (place !== null && useLooking.getState().at[place]?.path === path) stopLooking(place);
  });
}
