// Opening, starting and going to terminals, for the start screen, the
// palette and the keys.

import { goToPart } from "../../shell/parts";
import { say } from "../../lib/say";
import type { Place, Tab } from "../workspace/layout";
import { activeTab } from "../workspace/layout";
import { useWorkspace } from "../workspace/store";
import { terminalBackend } from "./backend";
import { openAgree } from "./guard/agree";
import { useTerminalPrefs } from "./prefs";
import { clear, copyOutput, findIn, focusTerminal, start, typeInto } from "./registry";
import { idIn, isLive, newPlace, placeFor, terminalState, TERMINAL_VIEW } from "./store";
import type { TerminalInfo, TerminalKind } from "./types";

export { clear, findIn };

/** Every tab there is, with its pane. */
const allTabs = (): { pane: string; tab: Tab }[] => useWorkspace.getState().layout.panes.flatMap((pane) => pane.tabs.map((tab) => ({ pane: pane.id, tab })));

/** Whether `kind` can start here: it is installed, and an agent's changes can be taken back. */
export const canStart = (info: TerminalInfo, kind: TerminalKind): boolean => kind === "shell" || (info.history && info.agents.some((agent) => agent.id === kind && agent.found));

/** Starts `kind` in the terminal `id`, after the one question for this vault. False when it did not start: its start screen says why. */
export async function launch(id: string, kind: TerminalKind, safe = useTerminalPrefs.getState().safe): Promise<boolean> {
  if (kind !== "shell") {
    if (!canStart(await terminalBackend().info(), kind)) return false;
    if (!(await openAgree())) return false;
  }
  // Closed while the question was open.
  const tabs = allTabs().filter(({ tab }) => idIn(tab.place) === id);
  if (tabs.length === 0) return false;
  for (const { tab } of tabs) useWorkspace.getState().settlePlace(tab.id, placeFor(id, kind));
  const starting = start(id, kind, safe);
  focusTerminal(id);
  return starting;
}

/** Opens a terminal in a tab of its own, and starts `kind` in it; without one it opens at the start screen. */
export async function openTerminal(kind: TerminalKind | null, how: "tab" | "right" = "tab"): Promise<void> {
  const place = newPlace();
  const ws = useWorkspace.getState();
  if (how === "right") ws.openRight(place);
  else ws.openTab(place);
  if (kind) await launch(idIn(place)!, kind);
}

/** Opens a shell with `command` typed and not entered: the person reads it, and presses Enter. */
export async function openWith(command: string): Promise<void> {
  const place = newPlace();
  const id = idIn(place)!;
  useWorkspace.getState().openTab(place);
  if (!(await launch(id, "shell"))) return;
  typeInto(id, command);
  say("The command is typed. Press Enter to run it.");
}

const isTerminal = (place: Place): boolean => place.view === TERMINAL_VIEW;

/** Goes to a terminal that is open, one that runs first; or, from a terminal, back to the page beside it or before it. */
export function goToTerminal(): void {
  const ws = useWorkspace.getState();
  const { layout, place } = ws;
  if (isTerminal(place)) {
    const beside = layout.panes.find((pane) => pane.id !== layout.focus && !isTerminal(activeTab(pane).place));
    if (!beside) return ws.goBack();
    ws.focusPane(beside.id);
    // What had the keyboard there has it again.
    document.querySelector<HTMLElement>(`[data-pane-id="${beside.id}"] [role="tab"][aria-selected="true"]`)?.focus();
    return goToPart(1);
  }
  const open = allTabs().filter(({ tab }) => isTerminal(tab.place));
  const best = open.find(({ tab }) => isLive(terminalState(idIn(tab.place) ?? ""))) ?? open[0];
  if (!best) return void openTerminal(null, "right");
  ws.selectTab(best.pane, best.tab.id);
  const id = idIn(best.tab.place);
  if (id !== null) focusTerminal(id);
}

/** Copies all that a terminal printed. */
export async function copyAll(id: string): Promise<void> {
  if (await copyOutput(id)) useWorkspace.getState().toast("Copied the output");
}
