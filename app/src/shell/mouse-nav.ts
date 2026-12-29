// The mouse's back and forward buttons move through the pane's places, as
// in a browser, instead of the webview leaving the app (which closed the
// page it showed).

import { useEffect } from "react";

import { isStepButton, MOUSE_BACK, stepBack, stepForward, stepsBlocked } from "../features/workspace/step";

/** The two halves of one press come within this long of each other. */
const HALVES_MS = 500;

/** Takes each press once. It may arrive twice, as the button's own event and as the webview going back in its history, in either
 * order and with another press between the two: whichever half comes first is the step, and its other half is let go. */
export function pressHalves(step: (button: number) => void, now = Date.now) {
  let waiting: { half: "button" | "history"; at: number }[] = [];
  return (half: "button" | "history", button = MOUSE_BACK): void => {
    const at = now();
    waiting = waiting.filter((w) => at - w.at < HALVES_MS);
    const other = waiting.findIndex((w) => w.half !== half);
    if (other >= 0) return void waiting.splice(other, 1);
    // The webview has nowhere to go forward to, so only Back has another half.
    if (button === MOUSE_BACK) waiting.push({ half, at });
    step(button);
  };
}

function stepFrom(button: number): void {
  if (stepsBlocked()) return;
  if (button === MOUSE_BACK) stepBack();
  else stepForward();
}

export function useMouseNavigation(): void {
  useEffect(() => {
    const press = pressHalves(stepFrom);
    const stop = (event: MouseEvent) => {
      if (isStepButton(event.button)) event.preventDefault();
    };
    const onUp = (event: MouseEvent) => {
      if (!isStepButton(event.button)) return;
      event.preventDefault();
      press("button", event.button);
    };
    // Some webviews turn the button into history navigation anyway: keep an
    // entry to land on, and take the move as Back.
    const guard = { kasten: "back-guard" };
    if (history.state?.kasten !== guard.kasten) history.pushState(guard, "");
    const onPop = () => {
      history.pushState(guard, "");
      press("history");
    };
    window.addEventListener("mousedown", stop);
    window.addEventListener("auxclick", stop);
    window.addEventListener("mouseup", onUp);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("mousedown", stop);
      window.removeEventListener("auxclick", stop);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("popstate", onPop);
    };
  }, []);
}
