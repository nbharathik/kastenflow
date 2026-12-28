// Tab sets, from the arrow beside a pane's "+": save the tabs open here under
// a name and open them all again later, pinned ones pinned (tab-sets.ts). A
// set can keep the window's layout too (its panes, the sidebar and the right
// panel) and belong to a project, whose card and overview then offer
// "Resume workspace" (workspaces.ts).

import type { RefObject } from "react";

import type { Pane } from "../features/workspace/tabs";
import { laterPart } from "../lib/later";
import { useTabSetsOpen } from "./tab-actions";

const TabSetsPanel = laterPart(() => import("./TabSetsPanel").then((m) => m.TabSetsPanel));

export function TabSets({ pane, anchor }: { pane: Pane; anchor: RefObject<HTMLButtonElement | null> }) {
  const open = useTabSetsOpen((s) => s.pane === pane.id);
  return open ? <TabSetsPanel pane={pane} button={anchor} onClose={() => useTabSetsOpen.setState({ pane: null })} /> : null;
}
