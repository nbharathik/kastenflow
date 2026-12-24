// Which pane and tab a view is in, for what each keeps to itself: a pane its
// right panel, a tab where its pages were left. A view outside the panes,
// such as a test's page, belongs to the focused pane and to no tab.

import { createContext, useContext } from "react";

import { useWorkspace } from "./store";

export const PaneContext = createContext<string | null>(null);
export const TabContext = createContext<string | null>(null);

/** The tab this view is in; null in a peek or on the side stack. */
export const useTabId = (): string | null => useContext(TabContext);

export function usePaneId(): string {
  const own = useContext(PaneContext);
  const focus = useWorkspace((s) => s.layout.focus);
  return own ?? focus;
}
