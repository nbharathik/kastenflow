import { useSyncExternalStore } from "react";

const query = () => (typeof window.matchMedia === "function" ? window.matchMedia("(max-height: 820px)") : null);

function watch(changed: () => void): () => void {
  const media = query();
  media?.addEventListener("change", changed);
  return () => media?.removeEventListener("change", changed);
}

/** Whether the window is short, so that Home's list draws fewer rows. Known here and not only in the
 * stylesheet: the line under the list counts what is drawn, and End goes to the last row in sight. */
export const useShortWindow = (): boolean => useSyncExternalStore(watch, () => query()?.matches ?? false);
