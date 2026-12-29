// Folding a part of a panel: it comes or goes at once, and what is under it slides from where it stood to where it stands. Only
// `translate` and `opacity` change, so the panel is laid out once and never on the way. Folded and opened again half-way, things go
// on from where they are seen. Nothing moves while motion is off.

import { type RefObject, useLayoutEffect, useRef } from "react";

import { EASE, moveMs, play } from "./motion.ts";

/** Nothing slides from further than this: a long part only comes in from the edge of the panel. */
const FAR = 600;

const running = new WeakMap<Element, Animation>();

function slide(node: Element, keyframes: Keyframe[]): void {
  running.get(node)?.cancel();
  const animation = play(node, keyframes, { duration: moveMs(node), easing: EASE });
  if (animation) running.set(node, animation);
}

const scrolls = (node: HTMLElement) => node === document.body || /auto|scroll/.test(getComputedStyle(node).overflowY);

/** What stands after `box`, up to the panel that scrolls, with where each is seen. */
function below(box: HTMLElement): Map<HTMLElement, number> {
  const found = new Map<HTMLElement, number>();
  for (let node: HTMLElement | null = box; node && !scrolls(node); node = node.parentElement) {
    for (let next = node.nextElementSibling; next; next = next.nextElementSibling) {
      if (next instanceof HTMLElement) found.set(next, next.getBoundingClientRect().top);
    }
  }
  return found;
}

/** Lets what is under `box` slide whenever `open` changes, and fades in `body`, the part that opened. */
export function useFoldGlide(box: RefObject<HTMLElement | null>, body: RefObject<HTMLElement | null>, open: boolean): void {
  const last = useRef<{ open: boolean; before: Map<HTMLElement, number> | null }>({ open, before: null });
  // While drawing, the panel still shows things as they were.
  if (last.current.open !== open) last.current = { open, before: box.current && moveMs(box.current) > 0 ? below(box.current) : null };
  useLayoutEffect(() => {
    const { before } = last.current;
    last.current.before = null;
    if (!before) return;
    if (open && body.current) slide(body.current, [{ opacity: 0, translate: "0 -4px" }, { opacity: 1, translate: "0 0" }]);
    // Slides that still run end first, so that every place is read as it will be.
    for (const node of before.keys()) running.get(node)?.cancel();
    const moves = [...before].map(([node, was]) => ({ node, by: Math.max(-FAR, Math.min(FAR, was - node.getBoundingClientRect().top)) }));
    for (const { node, by } of moves) if (Math.abs(by) >= 2) slide(node, [{ translate: `0 ${by}px` }, { translate: "0 0" }]);
  }, [box, body, open]);
}
