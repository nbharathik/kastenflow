// The one row under a pane's tabs: Back and Forward, where you are, and what
// can be done here. It is calm at rest (ui/PaneBar.tsx); what is in it comes
// from the page (bar-parts.tsx) or from the view (pane-bar.ts).

import { useRef } from "react";

import { journalPath } from "../features/journal/feed";
import { keyTitle } from "../features/shortcuts/store";
import { useWorkspace } from "../features/workspace/store";
import { activeTab, type Pane } from "../features/workspace/tabs";
import { noteAt } from "../features/workspace/tree";
import { isoDay } from "../lib/dates";
import { useShell } from "../lib/store";
import { IconButton } from "../ui/Button";
import { PaneBar } from "../ui/PaneBar";
import { AutonomousMark } from "./AutonomousMark";
import { useBoardParts, useJournalParts, usePageParts } from "./bar-parts";
import { usePaneBars } from "./pane-bar";
import { usePath } from "./path";
import { GlobalActions } from "./GlobalActions";
import { NewTabButton } from "./NewTab";
import { Trouble } from "./StatusAway";
import { StepButton } from "./StepButton";

/** `alone`: the row of tabs is left out (Settings), so what stands at its end stands here. */
export function TopBar({ pane, first, alone = false }: { pane: Pane; first: boolean; alone?: boolean }) {
  const { id: tab, place } = activeTab(pane);
  const notes = useWorkspace((s) => s.notes);
  const sidebarOpen = useShell((s) => s.sidebarOpen);
  const parts = usePaneBars((s) => s.of[tab]);
  const titleAway = usePaneBars((s) => s.titleAway[tab] === true);
  const bar = useRef<HTMLElement>(null);
  const journal = place.view === "journal";
  // A page, or the journal's day once it has a page.
  const note = place.view === "page" ? (place.path ? noteAt(notes, place.path) : undefined) : journal ? noteAt(notes, place.path ?? journalPath(isoDay(new Date()))) : undefined;

  const crumbs = usePath(place, parts, titleAway);
  const page = usePageParts(note, pane.id, bar);
  const board = useBoardParts(place.view === "boards" && place.path ? place.path : null);
  const day = useJournalParts(place.path, journal);
  const actions = [...(day.actions ?? []), ...(page.actions ?? []), ...(board.actions ?? []), ...(parts?.actions ?? [])];
  // The journal has two buttons of its own for the days, so its panel button is quiet.
  const panel = page.panel && { ...page.panel, quiet: journal };
  const more = [...(page.more ?? []), ...(board.more ?? []), ...(parts?.more ?? [])];

  return (
    <>
      <PaneBar
        ref={bar}
        start={
          <>
            {!sidebarOpen && first && <IconButton icon="sidebar" label="Show sidebar" title={keyTitle("Show sidebar", "sidebar")} onClick={() => useShell.getState().toggleSidebar()} />}
            <StepButton pane={pane} way="back" />
            <StepButton pane={pane} way="forward" />
          </>
        }
        crumbs={crumbs}
        middle={parts?.middle}
        aside={
          <>
            {first && <AutonomousMark />}
            {first && <Trouble />}
            {page.aside}
            {board.aside}
            {parts?.aside}
          </>
        }
        actions={actions}
        panel={panel}
        more={more}
        moreLabel={page.moreLabel ?? board.moreLabel}
        end={
          alone && (
            <span className="kasten-tabs-end">
              <NewTabButton />
              <GlobalActions />
            </span>
          )
        }
      />
      {page.opened}
    </>
  );
}
