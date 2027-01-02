// What the window's commands do where doing it plainly would show nothing: a
// pinned tab that stays, a panel no view has, a switch that acts on something
// out of sight. Each then says so in a notice.

import { useShell } from "../../../lib/store";
import { toggleSidebar } from "../../../shell/sidebar/shown";
import { useStudios } from "../../studio/studios";
import { usePrefs } from "../prefs";
import { isHomePlace } from "../home-page";
import { titleOf } from "../names";
import { arrangement, stepAtTop, togglePinned } from "../project-actions";
import { keyOfPath, projectKey } from "../project-order";
import { moveStep } from "../reorder";
import { pagesAtTop, studiosAtTop } from "../sidebar-rows";
import { useWorkspace } from "../store";
import { activeTab, focusedPane } from "../tabs";
import { holderOf, noteAt } from "../tree";

const workspace = () => useWorkspace.getState();
const shell = () => useShell.getState();

/** Runs `show` after leaving focus mode, which hides the panels. */
export function outOfFocusMode(show: () => void): void {
  if (shell().focusMode) shell().toggleFocus();
  show();
}

export function closeTab(): void {
  const { layout, notes, toast } = workspace();
  const pane = focusedPane(layout);
  const tab = activeTab(pane);
  if (tab.pinned) return toast("This tab is pinned, so it stays", { label: "Unpin it", run: () => workspace().togglePin(pane.id, tab.id) });
  if (layout.panes.length === 1 && pane.tabs.length === 1 && isHomePlace(notes, tab.place)) return toast("Only Home is open");
  workspace().closeTab();
}

export function reopenTab(): void {
  if (workspace().layout.closed.length === 0) return workspace().toast("No closed tab to open again");
  workspace().reopenTab();
}

export function switchSidebar(): void {
  const { focusMode, sidebarOpen } = shell();
  // Focus mode hides it, so asking for it shows it.
  if (focusMode) return outOfFocusMode(() => sidebarOpen || toggleSidebar());
  toggleSidebar();
}

/** Pins the page or project at the top of its list in the sidebar, which may be folded or out of sight. */
export function pinPage(path: string): void {
  const note = noteAt(workspace().notes, path);
  if (note?.kind !== "page" && note?.kind !== "project") return workspace().toast("Only a page can be pinned in the sidebar, not a card");
  const pinned = arrangement().pinnedProjects.includes(keyOfPath(path));
  togglePinned(path);
  workspace().toast(pinned ? "Unpinned in the sidebar" : "Pinned to the top of its list in the sidebar");
}

/** Moves the page or project a place up (-1) or down (1) in the sidebar: among those at its top, or in the page it is in. */
export function stepPage(path: string, step: -1 | 1): void {
  const { notes, toast } = workspace();
  const note = noteAt(notes, path);
  if (!note) return;
  const { folders } = useStudios.getState();
  const { kept, rest } = (folders.has(note.project ?? "") ? studiosAtTop : pagesAtTop)(notes, folders, arrangement());
  const shown = [...kept, ...rest].map(projectKey);
  const key = projectKey(note);
  if (holderOf(notes, note) || !shown.includes(key)) return void moveStep(path, step);
  const way = step < 0 ? "up" : "down";
  toast(stepAtTop(shown, key, step) ? `Moved “${titleOf(note)}” ${way} in the sidebar` : `“${titleOf(note)}” cannot go further ${way}`);
}

/** The right panel belongs to a page. */
export function togglePanel(): void {
  const { place, layout, toast } = workspace();
  if (place.view !== "page" && place.view !== "journal") return toast("The right panel belongs to a page. Open one first");
  const { focusMode, panels, openPanel } = shell();
  // Out of sight in focus mode, whether or not it is open: asking for it shows it.
  if (focusMode) return outOfFocusMode(() => openPanel(layout.focus));
  if (panels.includes(layout.focus)) shell().togglePanel(layout.focus);
  else openPanel(layout.focus);
}

export function toggleStack(): void {
  if (shell().focusMode) return outOfFocusMode(() => workspace().toggleStack(true));
  workspace().toggleStack();
}

export function switchWidth(width: "full" | "wide"): void {
  const { pageWidth, set } = usePrefs.getState();
  const next = pageWidth === width ? "normal" : width;
  set({ pageWidth: next });
  // On a page it is seen; anywhere else it would seem to do nothing.
  if (workspace().place.view !== "page") workspace().toast(`Pages are ${next === "normal" ? "of normal width" : next === "full" ? "full width" : "wide"} now`);
}

export function switchSidebarCards(): void {
  const { sidebarShowCards, set } = usePrefs.getState();
  set({ sidebarShowCards: !sidebarShowCards });
  workspace().toast(sidebarShowCards ? "Quick notes are hidden in the sidebar" : "Quick notes show under their projects in the sidebar");
}

export function switchOneTab(): void {
  const { hideOneTab, set } = usePrefs.getState();
  set({ hideOneTab: !hideOneTab });
  const { panes } = workspace().layout;
  // With several tabs or panes the row stays either way.
  if (panes.length > 1 || panes[0]!.tabs.length > 1) workspace().toast(hideOneTab ? "A single tab shows its row too" : "The row hides while there is only one tab");
}
