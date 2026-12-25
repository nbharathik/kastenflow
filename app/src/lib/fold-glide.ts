// Folding: what a section holds comes or goes at once, and everything under
// it slides from where it stood to where it stands. Only `translate` and
// `opacity` change, so the page is laid out once and never on the way. What
// is folded out fades in, and a fold turned round half-way goes on from
// where things are seen. Nothing moves while motion is off; where the
// computer asks for less motion only the fade is left.
//
// `useFoldGlide(ref, open)` is for a component that draws its own fold: `ref`
// is the box that holds the header and what it folds. `glideFold(box, change)`
// is for a fold that is changed by hand (the editor's toggles). The part that
// comes and goes is marked `data-fold-body`, or else is not faded.
// A list whose rows are marked `data-flip` slides by itself (lib/flip.ts).

import { useLayoutEffect, useRef, type RefObject } from "react";

import { NEAR, motionKind, slide, stopSlide } from "./flip";

/** More things under a fold than this, near the view: they take their places at once. */
const MOST = 120;
/** No slide comes from further than this: a long section only comes in from the edge of the view. */
const FAR = 600;

type Below = Map<HTMLElement, number>;

const scrolls = (el: HTMLElement) => el === document.body || el.hasAttribute("data-scroll-root") || /auto|scroll/.test(getComputedStyle(el).overflowY);

/** What stands under `box`, up to the part that scrolls, with where it is seen now. */
export function below(box: HTMLElement): Below | null {
  const found: Below = new Map();
  const end = window.innerHeight + NEAR;
  for (let el: HTMLElement | null = box; el && !scrolls(el); el = el.parentElement) {
    for (let next = el.nextElementSibling; next; next = next.nextElementSibling) {
      if (!(next instanceof HTMLElement)) continue;
      const at = next.getBoundingClientRect();
      // Beside it, or drawn over the page: it does not move with the fold. Below the view: nor does anything after it show.
      if (at.height === 0 && at.width === 0) continue;
      if (at.top > end) break;
      if (found.size === MOST) return null;
      found.set(next, at.top);
    }
  }
  return found;
}

const clamp = (n: number) => Math.max(-FAR, Math.min(FAR, n));

/** Slides what was read by `below` to where it stands now, and fades in what the fold opened. */
export function glide(box: HTMLElement, before: Below, open: boolean): void {
  const how = motionKind();
  if (!how) return;
  const body = open ? box.querySelector<HTMLElement>("[data-fold-body]") : null;
  if (body) slide(body, how === "fade" ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, translate: "0 -4px" }, { opacity: 1, translate: "0 0" }], how);
  if (how === "fade") return;
  // Slides that still run end first, so that every place is read as it will be.
  for (const el of before.keys()) stopSlide(el);
  const moves = [...before].map(([el, was]) => ({ el, dy: clamp(was - el.getBoundingClientRect().top) }));
  for (const { el, dy } of moves) if (Math.abs(dy) >= 2 && el.isConnected) slide(el, [{ translate: `0 ${dy}px` }, { translate: "0 0" }], how);
}

/** Does `change`, which folds or unfolds something in `box` there and then, and lets what is under it slide. */
export function glideFold(box: HTMLElement, open: boolean, change: () => void): void {
  const before = motionKind() ? below(box) : null;
  change();
  if (before) glide(box, before, open);
}

/** Lets what is under `box` slide whenever `open` changes. */
export function useFoldGlide(box: RefObject<HTMLElement | null>, open: boolean): void {
  const last = useRef<{ open: boolean; before: Below | null }>({ open, before: null });
  // While drawing, the page still shows things as they were.
  if (last.current.open !== open) last.current = { open, before: box.current && motionKind() ? below(box.current) : null };
  useLayoutEffect(() => {
    const { before } = last.current;
    last.current.before = null;
    if (box.current && before) glide(box.current, before, open);
  }, [box, open]);
}
