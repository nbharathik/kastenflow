// Whether the sidebar stands beside the page. A deck wants the whole window,
// so while a deck is all there is on the screen the sidebar is tucked away
// (Settings, Slides) and comes back with the next page. Showing it in a deck
// turns that off, so whoever wants it there keeps it.
//
// In a narrow window (a small one, or 200% of the usual size) it would take a
// third of the room, so there it is folded too, and shown it lies over the
// page until something is opened from it.

import { useSyncExternalStore } from "react";
import { create } from "zustand";

import { useWorkspace } from "../../features/workspace/store";
import { usePrefs } from "../../features/workspace/prefs";
import { activeTab, type Layout, type Place } from "../../features/workspace/tabs";
import { useShell } from "../../lib/store";

export const isDeckPlace = (place: Place): boolean => place.view === "slides" && Boolean(place.path);

/** Whether every pane shows a deck. */
export const onlyDecks = (layout: Layout): boolean => layout.panes.every((pane) => isDeckPlace(activeTab(pane).place));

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

/** Whether a deck keeps the sidebar out of sight now. */
const tucked = (): boolean => usePrefs.getState().hideSidebarInDecks && onlyDecks(useWorkspace.getState().layout);

export function useSidebarShown(): boolean {
  const open = useShell((s) => s.sidebarOpen);
  const decks = useWorkspace((s) => onlyDecks(s.layout));
  const hide = usePrefs((s) => s.hideSidebarInDecks);
  const narrow = useNarrowWindow();
  // A new project's name is typed in it, also from a deck.
  const naming = useShell((s) => s.namingProject);
  return open && !narrow && !(decks && hide && !naming);
}

/** Shows the sidebar, or hides it: in a deck for the decks, anywhere else for good. */
export function toggleSidebar(): void {
  const { sidebarOpen, focusMode } = useShell.getState();
  if (isNarrow()) {
    if (focusMode) useShell.setState({ focusMode: false });
    return useAsked.setState((s) => ({ asked: focusMode || !s.asked }));
  }
  if (!onlyDecks(useWorkspace.getState().layout)) return useShell.getState().toggleSidebar();
  const shown = sidebarOpen && !tucked() && !focusMode;
  usePrefs.getState().set({ hideSidebarInDecks: shown });
  useShell.setState({ focusMode: false, ...(shown ? {} : { sidebarOpen: true }) });
}
