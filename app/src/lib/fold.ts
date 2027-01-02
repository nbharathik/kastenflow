// Folding: what a section holds comes or goes at once, and everything round it
// stands at its new place in the same picture. Nothing glides there, nor as a
// panel opens beside the page: text that is moved step by step is drawn anew
// at every step, which is seen as a blur and a shake.
//
// The header stays where it was pressed: if a header that stuck to the top
// lost its rows, the page is scrolled to hold it.
//
// `useFold(ref, open)` is for a component that draws its own fold: `ref` is the
// box that holds the header and what it folds. `holding(head, change)` is for a
// fold that is changed by hand (the editor's toggles).

import { useLayoutEffect, useRef, type RefObject } from "react";

import { slideOf } from "./flip";

/** A header, and where it stood before the fold changed. */
interface Before {
  head: HTMLElement;
  top: number;
}

/** An element, or how to find it: one that is drawn anew by the fold is another afterwards. */
type Place = HTMLElement | (() => HTMLElement | null);
const at = (place: Place): HTMLElement | null => (typeof place === "function" ? place() : place);

/** Where an element stands in the window, without the slide that it, or the list it is in, may still be in (lib/flip.ts). */
function topOf(el: HTMLElement): number {
  let top = el.getBoundingClientRect().top;
  for (let up: HTMLElement | null = el; up; up = up.parentElement) top -= slideOf(up);
  return top;
}

const scrolls = (el: HTMLElement) => el === document.documentElement || el.hasAttribute("data-scroll-root") || (/auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1);

/** Scrolls what the header is in until it stands where it was, as far as that can be scrolled. */
function hold({ head, top }: Before): void {
  // Gone with its page, or in a tab that is not shown.
  if (!head.isConnected || head.getClientRects().length === 0) return;
  const by = topOf(head) - top;
  if (Math.abs(by) < 1) return;
  for (let el = head.parentElement; el; el = el.parentElement) if (scrolls(el)) return void (el.scrollTop += by);
}

/** Does `change`, which folds or unfolds something there and then, and keeps `head` where it is seen. */
export function holding(head: Place, change: () => void): void {
  const was = at(head);
  const top = was?.isConnected ? topOf(was) : null;
  change();
  const now = at(head);
  if (now && top !== null) hold({ head: now, top });
}

/** Keeps the header of the fold in `box` where it is seen whenever `open` changes, or `stage` (what it holds was read, say). The header is the
 * button with `aria-expanded`, or the box itself (`head: "box"`) for a button under what it unfolds. */
export function useFold(box: RefObject<HTMLElement | null>, open: boolean, { stage, head }: { stage?: unknown; head?: "box" | undefined } = {}): void {
  const last = useRef<{ open: boolean; stage: unknown; before: Before | null }>({ open, stage, before: null });
  // While drawing, the page still shows the header where it was.
  if (last.current.open !== open || last.current.stage !== stage) {
    const el = box.current;
    const top = el && head !== "box" ? (el.querySelector<HTMLElement>("[aria-expanded]") ?? el) : el;
    last.current = { open, stage, before: top && { head: top, top: topOf(top) } };
  }
  useLayoutEffect(() => {
    const { before } = last.current;
    last.current.before = null;
    if (before) hold(before);
  }, [box, open, stage]);
}
