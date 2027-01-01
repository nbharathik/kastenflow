// One step back or forward: the same for the toolbar, the keyboard, the
// mouse and the palette.

import { stopLooking, useLooking } from "../history/look-state";
import { usePeek } from "../peek/store";
import { useWorkspace } from "./store";
import { canGoBack, canGoForward, currentTab, type Layout } from "./tabs";

export type Way = "back" | "forward";

/** Whether the last thing pressed was a step, and which way it went. */
let stepping: Way | null = null;
export const isStepping = () => stepping !== null;
export const steppingWay = () => stepping;
/** Something else was pressed. */
export const endStepping = () => void (stepping = null);

/** Where the tab in front is, with what is ahead of it: a peek closed here opens again only as long as nothing went on from here. */
export function spotOf(layout: Layout): string {
  const tab = currentTab(layout);
  return JSON.stringify([tab.id, tab.place, tab.forward]);
}

/** Goes `steps` places back or forward at once. A peek belongs to the page it is over, so it closes as that page is left. */
export function goSteps(way: Way, steps = 1): void {
  stepping = way;
  const { layout, goBack, goForward } = useWorkspace.getState();
  const can = way === "back" ? canGoBack : canGoForward;
  if (!can(layout, currentTab(layout))) return;
  usePeek.getState().close();
  if (way === "back") goBack(steps);
  else goForward(steps);
}

/** One step back. An open peek is the last thing that was opened: the pages seen in it come first, one by one, then it closes, and closing it is a step too.
 * So is leaving an earlier version for the page as it is now: Back never goes past the page that was being looked at. */
export function stepBack(): void {
  const { peek, step, close } = usePeek.getState();
  if (!peek) {
    if (!stopLooking(currentTab(useWorkspace.getState().layout).id)) goSteps("back");
    return;
  }
  stepping = "back";
  if (!step("back")) close(spotOf(useWorkspace.getState().layout));
}

/** One step forward: the same way round. */
export function stepForward(): void {
  const { peek, closed, step, bringBack } = usePeek.getState();
  stepping = "forward";
  if (peek && step("forward")) return;
  if (!peek && closed?.at === spotOf(useWorkspace.getState().layout)) return bringBack();
  goSteps("forward");
}

/** Whether Back would do anything now. */
export function canStepBack(): boolean {
  const { layout } = useWorkspace.getState();
  const tab = currentTab(layout);
  return usePeek.getState().peek !== null || useLooking.getState().at[tab.id] !== undefined || canGoBack(layout, tab);
}

export function canStepForward(): boolean {
  const { layout } = useWorkspace.getState();
  const { peek, forward, closed } = usePeek.getState();
  return canGoForward(layout, currentTab(layout)) || (peek ? forward.length > 0 : closed?.at === spotOf(layout));
}

/** The dialogs open over the window, without those that are fading out. */
const dialogs = (): Element[] => [...document.querySelectorAll('[aria-modal="true"]')].filter((dialog) => !dialog.closest("[data-ghost]"));

/** Whether an open dialog keeps a step to itself. A center peek is a dialog too, and a step closes it. */
export const stepsBlocked = (): boolean => dialogs().some((dialog) => !dialog.matches(".kasten-peek-center"));

/** The mouse's side buttons. They step, so a press of one is not "a press outside" an open peek, which would close it before the step does. */
export const MOUSE_BACK = 3;
export const MOUSE_FORWARD = 4;
export const isStepButton = (button: number): boolean => button === MOUSE_BACK || button === MOUSE_FORWARD;
