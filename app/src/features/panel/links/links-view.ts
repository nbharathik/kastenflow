// How the panel's list of links is looked at: the filter chosen last, for as
// long as the window is open, and the panels whose small graph is shown, for
// as long as they are.

import { create } from "zustand";

import { useShell } from "../../../lib/store";
import type { Filter } from "./link-rows";

interface LinksView {
  filter: Filter;
  /** The panes whose panel shows the graph. */
  graphs: readonly string[];
  setFilter(filter: Filter): void;
  toggleGraph(pane: string): void;
}

export const useLinksView = create<LinksView>()((set) => ({
  filter: "all",
  graphs: [],
  setFilter: (filter) => set({ filter }),
  toggleGraph: (pane) => set((s) => ({ graphs: s.graphs.includes(pane) ? s.graphs.filter((p) => p !== pane) : [...s.graphs, pane] })),
}));

// A panel that is closed starts without its graph the next time.
useShell.subscribe(({ panels }) => {
  const { graphs } = useLinksView.getState();
  if (graphs.some((pane) => !panels.includes(pane))) useLinksView.setState({ graphs: graphs.filter((pane) => panels.includes(pane)) });
});
