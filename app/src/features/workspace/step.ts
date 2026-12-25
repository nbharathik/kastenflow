// One step back or forward: the same for the toolbar, the keyboard, the
// mouse and the palette.

import { usePeek } from "../peek/store";
import { useWorkspace } from "./store";
import { canGoBack, canGoForward, currentTab } from "./tabs";

export type Way = "back" | "forward";

/** Whether the last thing pressed was a step, and which way it went. */
let stepping: Way | null = null;
export const isStepping = () => stepping !== null;
export const steppingWay = () => stepping;
/** Something else was pressed. */
export const endStepping = () => void (stepping = null);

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

/** One step back. An open peek is the last thing that was opened, so it closes first, and closing it is the step. */
export function stepBack(): void {
  const { peek, close } = usePeek.getState();
  if (!peek) return goSteps("back");
  stepping = "back";
  close();
}

export const stepForward = (): void => goSteps("forward");

/** Whether Back would do anything now. */
export function canStepBack(): boolean {
  const { layout } = useWorkspace.getState();
  return usePeek.getState().peek !== null || canGoBack(layout, currentTab(layout));
}

export function canStepForward(): boolean {
  const { layout } = useWorkspace.getState();
  return canGoForward(layout, currentTab(layout));
}

/** The dialogs open over the window, without those that are fading out. */
const dialogs = (): Element[] => [...document.querySelectorAll('[aria-modal="true"]')].filter((dialog) => !dialog.closest("[data-ghost]"));

/** Whether an open dialog keeps a step to itself. A center peek is a dialog too, and a step closes it. */
export const stepsBlocked = (): boolean => dialogs().some((dialog) => !dialog.matches(".kasten-peek-center"));

/** The mouse's side buttons. They step, so a press of one is not "a press outside" an open peek, which would close it before the step does. */
export const MOUSE_BACK = 3;
export const MOUSE_FORWARD = 4;
export const isStepButton = (button: number): boolean => button === MOUSE_BACK || button === MOUSE_FORWARD;
