// Whether the app's window is too narrow for the list of groups beside a
// group: Settings then fills it and shows one of the two at a time.

import { useSyncExternalStore } from "react";

const LIMIT = 760;

const watch = (changed: () => void) => {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
};

export const useNarrow = (): boolean => useSyncExternalStore(watch, () => window.innerWidth <= LIMIT);
