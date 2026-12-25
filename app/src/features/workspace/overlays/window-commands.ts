// Palette commands for the window itself: moving tabs, closing a pane, tab
// sets, and what the window shows around the pages.

import { invoke } from "@tauri-apps/api/core";

import { inTauri } from "../../../lib/api";
import { canMoveBy, canSendAcross, moveTabBy, sendTabAcross, useTabSetsOpen, withFront } from "../../../shell/tab-actions";
import { usePrefs, type Density } from "../prefs";
import { useWorkspace } from "../store";
import type { Command } from "./commands";
import { outOfFocusMode, switchOneTab } from "./window-actions";

const other = (density: Density): Density => (density === "compact" ? "comfortable" : "compact");
const workspace = () => useWorkspace.getState();
const prefs = () => usePrefs.getState();

export const WINDOW_COMMANDS: Command[] = [
  { id: "tab-left", label: "Move tab left", words: "reorder order earlier", when: () => canMoveBy(-1), why: "This tab is the first already", run: () => withFront((pane, tab) => moveTabBy(pane, tab, -1)) },
  { id: "tab-right", label: "Move tab right", words: "reorder order later", when: () => canMoveBy(1), why: "This tab is the last already", run: () => withFront((pane, tab) => moveTabBy(pane, tab, 1)) },
  { id: "tab-across", label: "Move tab to the other pane", words: "split send beside", when: canSendAcross, why: "This is the only tab", run: () => withFront(sendTabAcross) },
  { id: "close-pane", label: "Close pane", words: "split unsplit side by side", when: () => workspace().layout.panes.length > 1, why: "There is only one pane", run: () => workspace().closePane(workspace().layout.focus) },
  { id: "tab-sets", label: "Tab sets and earlier tabs…", words: "save open tabs workspace session layout yesterday reopen", run: () => outOfFocusMode(() => useTabSetsOpen.setState({ pane: workspace().layout.focus })) },
  { id: "one-tab", label: "Show or hide the tabs while there is only one", words: "calm tab bar row strip", run: switchOneTab },
  { id: "status-bar", label: "Show or hide the status bar", words: "foot bottom backup notes count", run: () => prefs().set({ statusBar: !prefs().statusBar }) },
  { id: "sidebar-density", label: "Compact or comfortable sidebar", words: "density spacing rows tight", run: () => prefs().set({ sidebarDensity: other(prefs().sidebarDensity) }) },
  { id: "content-density", label: "Compact or comfortable lists and pages", words: "density spacing rows tight tables", run: () => prefs().set({ contentDensity: other(prefs().contentDensity) }) },
  // Everything typed is written first (src-tauri/src/closing); closing the window may leave the app running.
  { id: "quit", label: "Quit KastenFlow", words: "exit close leave end stop app", when: inTauri, why: "Only the desktop app can be quit from here", run: () => void invoke("quit_app").catch((err: unknown) => workspace().toast(String(err), "failed")) },
];
