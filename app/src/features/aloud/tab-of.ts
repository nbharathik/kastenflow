// The tab a page is read in: closing it ends the reading, though the editor
// is kept a while for a tab that is opened again.

import { activeTab, paneWith } from "../workspace/layout";
import { useWorkspace } from "../workspace/store";

/** The tab `dom` stands in; null outside the panes (a page in a window of its own). */
export function tabOf(dom: Element): string | null {
  const id = dom.closest<HTMLElement>(".kasten-pane")?.dataset.paneId;
  const pane = useWorkspace.getState().layout.panes.find((p) => p.id === id);
  return pane ? activeTab(pane).id : null;
}

/** Calls `closed` once when the tab is no longer open; returns how to stop watching. */
export function onTabClosed(tab: string | null, closed: () => void): () => void {
  if (tab === null) return () => {};
  const stop = useWorkspace.subscribe(({ layout }) => {
    if (paneWith(layout, tab)) return;
    stop();
    closed();
  });
  return stop;
}
