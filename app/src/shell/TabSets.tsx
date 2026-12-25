// Tab sets, at the end of a pane's tabs: save the tabs open here under a
// name and open them all again later, pinned ones pinned (tab-sets.ts). A set
// can keep the window's layout too (its panes, the sidebar and the right
// panel) and belong to a project, whose card and overview then offer
// "Resume workspace" (workspaces.ts).

import { useRef } from "react";

import { keyTitle } from "../features/shortcuts/store";
import type { Pane } from "../features/workspace/tabs";
import { laterPart } from "../lib/later";
import { IconButton } from "../ui/Button";
import { useTabSetsOpen } from "./tab-actions";

const TabSetsPanel = laterPart(() => import("./TabSetsPanel").then((m) => m.TabSetsPanel));

export function TabSets({ pane }: { pane: Pane }) {
  const open = useTabSetsOpen((s) => s.pane === pane.id);
  const setOpen = (on: boolean) => useTabSetsOpen.setState({ pane: on ? pane.id : null });
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <IconButton ref={button} icon="layers" label="Tab sets" title={keyTitle("Tab sets", "tab-sets")} size="sm" active={open} aria-expanded={open} data-quiet="" className="my-auto" onClick={() => setOpen(!open)} />
      {open && <TabSetsPanel pane={pane} button={button} onClose={() => setOpen(false)} />}
    </>
  );
}
