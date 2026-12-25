import { useSyncExternalStore } from "react";

/** The width from which a preview fits beside the list (as in field.css). */
const ROOM = "(min-width: 1100px)";

const query = () => (typeof window.matchMedia === "function" ? window.matchMedia(ROOM) : null);

function watch(changed: () => void): () => void {
  const media = query();
  media?.addEventListener("change", changed);
  return () => media?.removeEventListener("change", changed);
}

/** Whether the window is wide enough for the preview beside the list. */
export const useRoomBeside = (): boolean => useSyncExternalStore(watch, () => query()?.matches ?? false);
