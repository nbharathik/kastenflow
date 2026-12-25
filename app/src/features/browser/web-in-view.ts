// A web page in a browser tab is drawn over everything of the window's own, so
// the round AI button would be under it, or the page would have to step aside
// for the button for good. While one is in front the chat's button stands at
// the top right instead, and the notices keep to the sidebar's corner.

import { useWorkspace } from "../workspace/store";
import { activeTab } from "../workspace/tabs";

/** A web page is the tab in front of some pane. */
export const useWebInView = (): boolean => useWorkspace((s) => s.layout.panes.some((pane) => activeTab(pane).place.view === "web" && Boolean(activeTab(pane).place.url)));
