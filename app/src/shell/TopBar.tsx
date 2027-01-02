// The one row under a pane's tabs: Back and Forward, where you are, and what
// can be done here (ui/PaneBar.tsx). What is in it comes from the page
// (bar-parts.tsx) or from the view (pane-bar.ts).

import { useRef } from "react";

import { HiddenMark } from "../features/hidden-from-ai/HiddenMark";
import { useHiddenFromAi } from "../features/hidden-from-ai/store";
import { pageOfPlace } from "../features/journal/day-path";
import { howFrom, useWorkspace } from "../features/workspace/store";
import { activeTab, type Pane } from "../features/workspace/tabs";
import { noteAt } from "../features/workspace/tree";
import { isoDay } from "../lib/dates";
import { PaneBar, type PaneCrumb } from "../ui/PaneBar";
import { AutonomousMark } from "./AutonomousMark";
import { useBoardParts, useJournalParts, usePageParts } from "./bar-parts";
import { usePaneBars } from "./pane-bar";
import { toTop } from "./pane-top";
import { usePath } from "./path";
import { useEndRoom } from "./frame/end-room";
import { NewTabButton } from "./NewTab";
import { Trouble } from "./StatusAway";
import { ShowSidebar } from "./SidebarButton";
import { StepButton } from "./StepButton";

/** A deck has a row of its own, with the way back in it, so this one is left out there.
 * `alone`: the row of tabs is left out (Settings), so this is the window's top, and what stands at its ends stands here. */
export function TopBar({ pane, alone = false }: { pane: Pane; alone?: boolean }) {
  const { id: tab, place, back } = activeTab(pane);
  const notes = useWorkspace((s) => s.notes);
  const parts = usePaneBars((s) => s.of[tab]);
  const bar = useRef<HTMLElement>(null);
  const journal = place.view === "journal";
  // A page, or the journal's day once it has a page.
  const note = place.view === "page" ? (place.path ? noteAt(notes, place.path) : undefined) : journal ? noteAt(notes, pageOfPlace(place, isoDay(new Date()))) : undefined;

  useEndRoom(bar, alone);
  const way = usePath(place, parts, back);
  const hidden = useHiddenFromAi(place.path);
  const crumbs = way.map((crumb, i): PaneCrumb => {
    if (i < way.length - 1) return crumb;
    // Where you are: a press goes to the top of it, and with a key it is as any other link. What is hidden from AI says so beside its name.
    const mark = hidden && crumb.id === place.path ? <HiddenMark path={place.path} /> : crumb.mark;
    return { ...crumb, mark, onOpen: (event) => (howFrom(event) === "here" ? toTop(pane.id) : crumb.onOpen ? crumb.onOpen(event) : useWorkspace.getState().go(place, howFrom(event))) };
  });
  const page = usePageParts(note, pane.id, bar);
  const board = useBoardParts(place.view === "boards" && place.path ? place.path : null, pane.id);
  const day = useJournalParts(place.path, journal);
  // An open board's own come a moment later: first in the row, so that what stands there keeps its place, and its menu in place of the few rows that were there.
  const actions = board.actions ? [...(parts?.actions ?? []), ...board.actions] : [...(day.actions ?? []), ...(page.actions ?? []), ...(parts?.actions ?? [])];
  const more = board.more ? (parts?.more ?? board.more) : [...(day.more ?? []), ...(page.more ?? []), ...(parts?.more ?? [])];

  return (
    <>
      <PaneBar
        ref={bar}
        top={alone}
        start={
          <>
            {alone && <ShowSidebar />}
            <StepButton pane={pane} way="back" />
            <StepButton pane={pane} way="forward" />
          </>
        }
        crumbs={crumbs}
        middle={parts?.middle}
        aside={
          <>
            {alone && <AutonomousMark />}
            {alone && <Trouble />}
            {page.aside}
            {board.aside}
            {parts?.aside}
          </>
        }
        actions={actions}
        panel={page.panel ?? board.panel}
        more={more}
        moreLabel={page.moreLabel ?? board.moreLabel}
        end={
          alone && (
            <span className="kasten-tabs-end">
              <NewTabButton pane={pane} />
            </span>
          )
        }
      />
      {page.opened}
    </>
  );
}
