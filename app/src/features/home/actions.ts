// What Home can start: the "+ New" menu and the actions the capture field
// lists when it begins with "/". One list, so they never disagree.

import { useShell } from "../../lib/store";
import type { IconName } from "../../ui/Icon";
import { startNewBoard } from "../boards/store";
import { newItems } from "../../plugins/contributions";
import { keyLabel, useKeys } from "../shortcuts/store";
import { smartAvailable } from "../smart/availability";
import { smartChoices } from "../smart/author/starter-list";
import { startNewDeck } from "../slides/store";
import { captureCard } from "../workspace/capture-card";
import { useWorkspace } from "../workspace/store";
import { newProject } from "./new-project";

export interface HomeAction {
  id: string;
  label: string;
  icon: IconName;
  /** Words besides the label that find it in the capture field's list. */
  words?: string;
  /** The shortcut shown beside it, if it has one. */
  keys?: string;
  run(): void;
  /** The "+ New" menu opens these beside the row (a submenu); the capture field lists them as rows of their own. */
  choices?: HomeAction[];
}

/** The ways to start something new, as the "+ New" menu lists them. */
export function newActions(): HomeAction[] {
  const keymap = useKeys.getState().keymap;
  const ws = useWorkspace.getState();
  return [
    { id: "page", label: "New page", icon: "compose", words: "write document", keys: keyLabel(keymap, "new-page"), run: () => ws.newPage() },
    { id: "note", label: "Quick note", icon: "inbox", words: "capture card thought", keys: keyLabel(keymap, "new-card"), run: () => captureCard() },
    { id: "journal", label: "Today's journal", icon: "journal", words: "diary day", keys: keyLabel(keymap, "journal"), run: () => void ws.openJournal() },
    { id: "template", label: "From a template", icon: "template", words: "gallery start", keys: keyLabel(keymap, "templates"), run: () => useShell.getState().openGallery({}) },
    { id: "project", label: "New project", icon: "project", words: "folder plan", run: newProject },
    { id: "deck", label: "New deck", icon: "present", words: "slides presentation", keys: keyLabel(keymap, "new-deck"), run: () => startNewDeck() },
    { id: "board", label: "New whiteboard", icon: "board", words: "canvas map sketch", keys: keyLabel(keymap, "new-board"), run: () => startNewBoard() },
    // Only while smart pages are on (Settings → Plugins); a page made here is in the library, so the vault's plugin decides.
    ...(smartAvailable()
      ? [{ id: "smart", label: "New smart page", icon: "code" as const, words: "smart app dashboard tracker gallery map timeline live view", run: () => void import("../smart/author/starter-picker").then((m) => m.chooseStarter()) }]
      : []),
    // What plugins start come after the app's own.
    ...newItems(),
  ];
}

/** What the capture field offers after "/": the new things, and search. */
export function slashActions(): HomeAction[] {
  const keymap = useKeys.getState().keymap;
  // A row with choices is listed with them, each as a row of its own; "/smart" shows the first starters beside the gallery that "New smart page" opens.
  const rows = newActions().flatMap((action) => [action, ...(action.choices ?? (action.id === "smart" ? smartChoices() : []))]);
  return [...rows, { id: "search", label: "Search", icon: "search", words: "find palette", keys: keyLabel(keymap, "palette"), run: () => useShell.getState().setPalette(true) }];
}

/** The actions whose label or words hold `typed`, in their order. */
export function matchingActions(actions: readonly HomeAction[], typed: string): HomeAction[] {
  const q = typed.trim().toLowerCase();
  if (!q) return [...actions];
  return actions.filter((a) => a.label.toLowerCase().includes(q) || (a.words ?? "").includes(q));
}
