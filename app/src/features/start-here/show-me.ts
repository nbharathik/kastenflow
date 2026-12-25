// "Show me": brings the place of a step into view and points at it. The step
// itself stays the person's to do.

import { create } from "zustand";

import { useShell } from "../../lib/store";
import { useWorkspace } from "../workspace/store";
import type { Step } from "./places";

/** What is pointed at now. */
export const useShown = create<{ step: Step | null; el: HTMLElement | null }>(() => ({ step: null, el: null }));

export const stopShowing = (): void => useShown.setState({ step: null, el: null });

const inSight = (el: HTMLElement) => {
  const box = el.getBoundingClientRect();
  return box.width > 0 && box.height > 0 && !el.closest("[inert]");
};

/** The first of a step's places that is on the page. */
export function placeOfStep(step: Step): HTMLElement | null {
  for (const selector of step.at) {
    const found = [...document.querySelectorAll<HTMLElement>(selector)].find(inSight);
    if (found) return found;
  }
  return null;
}

/** How long a view may take to be there before "Show me" says it in words only. */
const WAIT_MS = 4000;

export function showMe(step: Step): void {
  stopShowing();
  if (step.open === "sidebar") useShell.setState({ sidebarOpen: true, focusMode: false });
  if (step.open === "home") useWorkspace.getState().go({ view: "home" });
  if (step.open === "page") useWorkspace.getState().newPage();
  const began = performance.now();
  const look = () => {
    const el = placeOfStep(step);
    if (!el && performance.now() - began < WAIT_MS) return void setTimeout(look, 60);
    if (!el) return useWorkspace.getState().toast(step.say);
    el.scrollIntoView?.({ block: "nearest" });
    // The keyboard goes there too, so Enter does what is pointed at. A new page keeps its own caret.
    if (step.open !== "page") el.focus({ preventScroll: true });
    useShown.setState({ step, el });
  };
  look();
}
