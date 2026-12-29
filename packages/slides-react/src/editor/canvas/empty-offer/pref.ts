// Whether an empty blank slide offers its layouts: a choice about the window, kept in this browser and shared by every deck that is open.

import { useSyncExternalStore } from "react";

import { readFlag, writeFlag } from "../../ui-prefs.ts";

const KEY = "ks-offer-layouts";
const listeners = new Set<() => void>();
let on: boolean | null = null;

export const offersLayouts = (): boolean => (on ??= readFlag(KEY, true));

export function setOffersLayouts(next: boolean): void {
  on = next;
  writeFlag(KEY, next);
  for (const listener of [...listeners]) listener();
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useOffersLayouts = (): boolean => useSyncExternalStore(subscribe, offersLayouts, offersLayouts);
