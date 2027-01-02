// Opening, starting and going to terminals, for the main page, the palette and
// the keys.

import { goToPart } from "../../shell/parts";
import { say } from "../../lib/say";
import { activeTab, type Pane, type Place, type Tab } from "../workspace/layout";
import { useWorkspace, type OpenHow } from "../workspace/store";
import { terminalBackend } from "./backend";
import { openAgree } from "./guard/agree";
import { useTerminalPrefs } from "./prefs";
import { clear, copyOutput, findIn, focusTerminal, start, typeInto } from "./registry";
import { idIn, isLive, newPlace, placeFor, terminalState, TERMINAL_VIEW, useTerminals } from "./store";
import type { TerminalInfo, TerminalKind } from "./types";

export { clear, findIn };

const ws = () => useWorkspace.getState();

/** Every tab there is, with its pane. */
const allTabs = (): { pane: Pane; tab: Tab }[] => ws().layout.panes.flatMap((pane) => pane.tabs.map((tab) => ({ pane, tab })));
/** The tab that shows a terminal, in front or not. */
const tabWith = (id: string) => allTabs().find(({ tab }) => idIn(tab.place) === id);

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
  for (const { tab } of tabs) ws().settlePlace(tab.id, placeFor(id, kind));
  const starting = start(id, kind, safe);
  focusTerminal(id);
  return starting;
}

/** Steps back in the focused tab `here` when its step before is its own; false when it has none. */
function stepBack(here: string): boolean {
  const { layout, goBack } = ws();
  const tab = activeTab(layout.panes.find((pane) => pane.id === layout.focus)!);
  const last = tab.back.at(-1);
  if (tab.id !== here || !last || (last.tab && last.tab !== here)) return false;
  goBack();
  return true;
}

/** Closes the main page's tab once it has led to another; the only tab of its pane stays. */
function closeMain(here: string): void {
  const pane = ws().layout.panes.find((p) => p.tabs.some((t) => t.id === here));
  if (pane && pane.tabs.length > 1) ws().closeTab(pane.id, here);
}

/** How many of its own steps back a tab has to what is no terminal; 0 for none. */
function stepsToPage(tab: Tab): number {
  const at = tab.back.findLastIndex((step) => step.view !== TERMINAL_VIEW || (step.tab !== undefined && step.tab !== tab.id));
  return at < 0 || tab.back[at]!.tab ? 0 : tab.back.length - at;
}

/** Whether something comes back in a terminal's place when it goes to the right. */
export function canGoBeside(id: string): boolean {
  const at = tabWith(id);
  return at !== undefined && (stepsToPage(at.tab) > 0 || at.pane.tabs.length > 1);
}

/** Takes the terminal in front to the right, and brings back here the page that was there before it. */
export function besidePage(id: string): void {
  const at = tabWith(id);
  if (!at) return;
  const steps = stepsToPage(at.tab);
  ws().focusPane(at.pane.id);
  if (steps > 0) {
    ws().goBack(steps);
    ws().openRight(at.tab.place);
  } else ws().splitTab(at.pane.id, at.tab.id, at.pane.id);
  focusTerminal(id);
}

/** Puts the terminal `id` to the right of what the main page's tab `here` showed before. */
function putBeside(id: string, place: Place, here: string): void {
  const stepped = stepBack(here);
  const at = tabWith(id);
  // What was there before is the very terminal.
  if (at?.tab.id === here) return besidePage(id);
  if (at) {
    const { layout } = ws();
    const next = layout.panes[layout.panes.findIndex((pane) => pane.id === layout.focus) + 1];
    if (next) ws().moveTab(at.pane.id, at.tab.id, next.id, next.tabs.length);
    else ws().splitTab(at.pane.id, at.tab.id, layout.focus);
  } else ws().openRight(place);
  if (!stepped) closeMain(here);
}

/** Goes from the main page in the tab `here` to a terminal that runs: where it is in sight already, in the tab it has, which comes to this pane, or else right here. */
export function showTerminal(id: string, here: string, how: OpenHow = "here"): void {
  const terminal = terminalState(id);
  if (!terminal) return;
  const place = placeFor(id, terminal.kind);
  const at = tabWith(id);
  const mine = allTabs().find(({ tab }) => tab.id === here)?.pane;
  if (at?.pane.active === at?.tab.id && at) ws().focusPane(at.pane.id);
  else if (how === "right" || how === "split") putBeside(id, place, here);
  else if (!at || !mine) {
    if (how === "tab") ws().openTab(place);
    else ws().settlePlace(here, place, true);
  } else {
    const stepped = stepBack(here);
    if (at.pane.id === mine.id) ws().selectTab(mine.id, at.tab.id);
    else ws().moveTab(at.pane.id, at.tab.id, mine.id, mine.tabs.length);
    if (!stepped) closeMain(here);
  }
  focusTerminal(id);
}

/** Starts `kind` to the right of what the main page's tab `here` showed before. */
export async function startBeside(kind: TerminalKind, here: string, safe: boolean): Promise<void> {
  const place = newPlace();
  const stepped = stepBack(here);
  ws().openRight(place);
  if (!stepped) closeMain(here);
  await launch(idIn(place)!, kind, safe);
}

/** Opens a terminal in a tab of its own, and starts `kind` in it; without one it opens at the main page. */
export async function openTerminal(kind: TerminalKind | null, how: "tab" | "right" = "tab"): Promise<void> {
  const place = newPlace();
  if (how === "right") ws().openRight(place);
  else ws().openTab(place);
  if (kind) await launch(idIn(place)!, kind);
}

/** Opens a shell with `command` typed and not entered: the person reads it, and presses Enter. */
export async function openWith(command: string): Promise<void> {
  const place = newPlace();
  const id = idIn(place)!;
  ws().openTab(place);
  if (!(await launch(id, "shell"))) return;
  typeInto(id, command);
  say("The command is typed. Press Enter to run it.");
}

const isTerminal = (place: Place): boolean => place.view === TERMINAL_VIEW;

/** Goes to a terminal, one that runs first; or, from a terminal, back to the page beside it or before it. */
export function goToTerminal(): void {
  const { layout, place } = ws();
  if (isTerminal(place)) {
    const beside = layout.panes.find((pane) => pane.id !== layout.focus && !isTerminal(activeTab(pane).place));
    if (!beside) return ws().goBack();
    ws().focusPane(beside.id);
    // What had the keyboard there has it again.
    document.querySelector<HTMLElement>(`[data-pane-id="${beside.id}"] [role="tab"][aria-selected="true"]`)?.focus();
    return goToPart(1);
  }
  const open = allTabs().filter(({ tab }) => isTerminal(tab.place));
  const live = open.find(({ tab }) => isLive(terminalState(idIn(tab.place) ?? "")));
  // One whose tab was closed: the newest.
  const away = live ? undefined : Object.values(useTerminals.getState().of).findLast(isLive);
  if (away) {
    ws().openRight(placeFor(away.id, away.kind));
    return focusTerminal(away.id);
  }
  const best = live ?? open[0];
  if (!best) return void openTerminal(null, "right");
  ws().selectTab(best.pane.id, best.tab.id);
  const id = idIn(best.tab.place);
  if (id !== null) focusTerminal(id);
}

/** Copies all that a terminal printed. */
export async function copyAll(id: string): Promise<void> {
  if (await copyOutput(id)) ws().toast("Copied the output");
}
