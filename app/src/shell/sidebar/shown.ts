// Whether the sidebar stands beside the page. It is as the person left it, in
// every view: opening something never hides it or brings it back.
//
// In a narrow window (a small one, or 200% of the usual size) it would take a
// third of the room, so there it is folded too, and shown it lies over the
// page until something is opened from it.

import { useSyncExternalStore } from "react";
import { create } from "zustand";

import type { Place } from "../../features/workspace/tabs";
import { useShell } from "../../lib/store";

export const isDeckPlace = (place: Place): boolean => place.view === "slides" && Boolean(place.path);

/** Under this width the sidebar does not stand beside the page. */
const NARROW = 760;
const isNarrow = () => window.innerWidth < NARROW;
const watchWidth = (heard: () => void) => {
  window.addEventListener("resize", heard);
  return () => window.removeEventListener("resize", heard);
};
const useNarrowWindow = () => useSyncExternalStore(watchWidth, isNarrow);

/** In a narrow window: whether it was asked for, and lies over the page. */
const useAsked = create<{ asked: boolean }>(() => ({ asked: false }));
export function useSidebarAsked(): boolean {
  const asked = useAsked((s) => s.asked);
  // A new project's name is typed in it.
  const naming = useShell((s) => s.namingProject);
  const narrow = useNarrowWindow();
  return (asked || naming) && narrow;
}
export const putSidebarAway = (): void => useAsked.setState({ asked: false });

export function useSidebarShown(): boolean {
  const open = useShell((s) => s.sidebarOpen);
  return !useNarrowWindow() && open;
}

/** Shows the sidebar, or hides it. */
export function toggleSidebar(): void {
  if (!isNarrow()) return useShell.getState().toggleSidebar();
  const { focusMode } = useShell.getState();
  if (focusMode) useShell.setState({ focusMode: false });
  useAsked.setState((s) => ({ asked: focusMode || !s.asked }));
}
