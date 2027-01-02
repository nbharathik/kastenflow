// Whether a frame inside a box has the keys. A frame is a page of its own: no style of this one matches while the focus is in it, and
// nothing is heard as the focus goes from one frame to the next. One watch for the whole window looks for it, and only while asked.

import { useCallback, useSyncExternalStore, type RefObject } from "react";

import { startInterval } from "./use-interval";

/** How often it is looked at again while a frame has the focus. */
const LOOK_MS = 300;

const asking = new Set<() => void>();
let inside: Element | null = null;
let rest: (() => void) | null = null;

function sleep(): void {
  rest?.();
  rest = null;
}

function look(): void {
  const at = document.activeElement;
  const now = at instanceof HTMLIFrameElement ? at : null;
  if (now && !rest) rest = startInterval(look, LOOK_MS);
  if (!now) sleep();
  if (now === inside) return;
  inside = now;
  for (const tell of asking) tell();
}

const EVENTS = ["blur", "focus", "focusin"] as const;

function ask(tell: () => void): () => void {
  if (asking.size === 0) for (const name of EVENTS) window.addEventListener(name, look);
  asking.add(tell);
  return () => {
    asking.delete(tell);
    if (asking.size > 0) return;
    for (const name of EVENTS) window.removeEventListener(name, look);
    sleep();
    inside = null;
  };
}

/** True while a frame in `box` has the focus: it was clicked into, or the keyboard went there. */
export function useFrameFocus(box: RefObject<HTMLElement | null>): boolean {
  const here = useCallback(() => inside !== null && box.current !== null && box.current.contains(inside), [box]);
  return useSyncExternalStore(ask, here, () => false);
}
