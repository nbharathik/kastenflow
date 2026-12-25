// What a view was showing, for the way back to it: the month of a calendar,
// the words typed in a filter. Going from a list to one of its pages in the
// same tab closes the list, and Back makes it again; this gives it back what
// it showed. Going to the view anew starts it afresh. In this window's
// memory only.

import { createContext, useContext, useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from "react";

import { placeKey } from "./drafts";
import type { Place } from "./layout";

/** One key for a place in a tab; a new page's draft and the page it becomes are one place. */
export const placeIn = (tab: string, { view, path }: Place): string => `${tab}|${view}|${path ? placeKey(path) : ""}`;

/** The place (`placeIn`) a view is shown at; null outside the tabs. */
export const PlaceContext = createContext<string | null>(null);

const kept = new Map<string, Map<string, unknown>>();
/** Places remembered at most; the one shown longest ago is forgotten first. */
const MOST = 100;

function keep(place: string, name: string, value: unknown): void {
  const had = kept.get(place) ?? new Map<string, unknown>();
  kept.delete(place);
  kept.set(place, had.set(name, value));
  if (kept.size > MOST) kept.delete(kept.keys().next().value!);
}

/** The place is gone to anew: it starts afresh. */
export const forgetPlaceState = (place: string): void => void kept.delete(place);

/** As `useState`, for what must be the same when Back or Forward returns to the view. `name` is its own within the view. */
export function usePlaceState<T>(name: string, initial: T | (() => T)): [T, Dispatch<SetStateAction<T>>] {
  const place = useContext(PlaceContext);
  const [value, setValue] = useState<T>(() => {
    const had = place === null ? undefined : kept.get(place);
    return had?.has(name) ? (had.get(name) as T) : initial instanceof Function ? initial() : initial;
  });
  useEffect(() => {
    if (place !== null) keep(place, name, value);
  }, [place, name, value]);
  return [value, setValue];
}

/** The same for what draws nothing by itself (where a picture is panned to): a ref that Back finds as it was left. */
export function usePlaceRef<T>(name: string, initial: T): RefObject<T> {
  const place = useContext(PlaceContext);
  const [held] = useState(() => (place === null ? undefined : (kept.get(place)?.get(name) as RefObject<T> | undefined)) ?? { current: initial });
  useEffect(() => {
    if (place !== null) keep(place, name, held);
  }, [place, name, held]);
  return held;
}
