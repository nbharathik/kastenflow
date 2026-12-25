// Asks for a search in the Search view: Ctrl+Shift+F, "Search everything" in
// the palette. A Search open in this pane is shown again; without a query it is
// as it was left, with its words selected to be typed over.

import { useEffect, useRef } from "react";

import { useTabId } from "../workspace/pane-context";
import { useWorkspace } from "../workspace/store";
import { currentTab, focusedPane } from "../workspace/tabs";

let pending: string | null = null;
/** The Search views on show, by their tab. */
const views = new Map<string, (query: string) => void>();

/** Opens Search looking for `query`; "" only puts the caret in its field. */
export function searchEverything(query = ""): void {
  const workspace = useWorkspace.getState();
  if (focusedPane(workspace.layout).tabs.some((tab) => tab.place.view === "search")) workspace.openTab({ view: "search" });
  else workspace.go({ view: "search" });
  const shown = views.get(currentTab(useWorkspace.getState().layout).id);
  if (shown) shown(query);
  // Not drawn yet: it takes this when it is.
  else pending = query;
}

/** Lets the Search view in this tab take what is asked. */
export function useSearchRequests(onQuery: (query: string) => void): void {
  const tab = useTabId();
  const latest = useRef(onQuery);
  useEffect(() => {
    latest.current = onQuery;
  });
  useEffect(() => {
    if (tab === null) return;
    const take = (query: string) => latest.current(query);
    views.set(tab, take);
    if (pending !== null && currentTab(useWorkspace.getState().layout).id === tab) {
      const query = pending;
      pending = null;
      take(query);
    }
    return () => void (views.get(tab) === take && views.delete(tab));
  }, [tab]);
}
