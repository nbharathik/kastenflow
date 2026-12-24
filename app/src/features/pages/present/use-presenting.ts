// Where the page in a frame is in its presentation, for the page around the editor.

import { useSyncExternalStore, type RefObject } from "react";

import { onPresenting, presentingIn, type PresentInfo } from "../editor/sections/presenting";

/** Where a page was scrolled to before it was presented, by its scroller: its slides scroll there meanwhile. */
const beforeTalk = new WeakMap<HTMLElement, number>();

/** Holds the reader's place while the page is presented; returns how to give it back at the end. */
export function holdPlace(scroller: () => HTMLElement | null, place: number): () => void {
  const pane = scroller();
  if (pane) beforeTalk.set(pane, place);
  return () => {
    if (pane) beforeTalk.delete(pane);
    const back = () => {
      const now = scroller();
      if (now) now.scrollTop = place;
    };
    back();
    requestAnimationFrame(back);
  };
}

/** How far down the page the reader is; while it is presented, where they were before. */
export const readingPlace = (scroller: HTMLElement | null): number => (scroller ? (beforeTalk.get(scroller) ?? scroller.scrollTop) : 0);

/** The slide the editor in `frame` is showing, or null when it is not being presented. The same page open in
 * another pane is presented there, not here. */
export function usePresenting(frame: RefObject<HTMLElement | null>): PresentInfo | null {
  return useSyncExternalStore(onPresenting, () => presentingIn(frame.current));
}
