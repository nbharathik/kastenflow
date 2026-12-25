// Moving tabs without dragging them: from a tab's menu, the palette or a key.

import { create } from "zustand";

import { otherPane, stepOf } from "../features/workspace/tab-moves";
import { activeTab, focusedPane, type Pane } from "../features/workspace/tabs";
import { useWorkspace } from "../features/workspace/store";
import { say } from "../lib/say";

const ws = () => useWorkspace.getState();

/** Moves a tab one place along its row, saying where it is then. */
export function moveTabBy(pane: Pane, tabId: string, step: -1 | 1): void {
  const to = stepOf(pane, tabId, step);
  if (to === null) return;
  ws().moveTab(pane.id, tabId, pane.id, to);
  say(`Tab ${to + 1} of ${pane.tabs.length}`);
}

/** Sends a tab to the pane beside its own, or makes that pane. */
export function sendTabAcross(pane: Pane, tabId: string): void {
  const other = otherPane(ws().layout, pane.id);
  if (other) ws().moveTab(pane.id, tabId, other.id, other.tabs.length);
  else ws().splitTab(pane.id, tabId, pane.id);
  say("Moved to the other pane");
}

/** Whether the tab in front has somewhere to go. */
export const canMoveBy = (step: -1 | 1): boolean => {
  const pane = focusedPane(ws().layout);
  return stepOf(pane, pane.active, step) !== null;
};
export const canSendAcross = (): boolean => ws().layout.panes.length > 1 || focusedPane(ws().layout).tabs.length > 1;

/** Runs `action` on the tab in front. */
export function withFront(action: (pane: Pane, tabId: string) => void): void {
  const pane = focusedPane(ws().layout);
  action(pane, activeTab(pane).id);
}

/** The pane whose tab sets are open. */
export const useTabSetsOpen = create<{ pane: string | null }>()(() => ({ pane: null }));
