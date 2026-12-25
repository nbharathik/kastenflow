// The parts beside the slide (the strip, the panels, the columns) come in from their side and go out to it. The room is given and taken
// back at once, in one drawing, so the slide is laid out once and glides to its place (canvas/stage-zoom.ts); what goes lies over it
// meanwhile. Opened again before it has gone, it turns round from where it is seen.

import { type RefObject, useLayoutEffect, useRef, useState } from "react";

import { EASE, leaveCopy, motionOn, pass, play, slowMs } from "../motion.ts";

/** What is drawn of a part that is `wanted` (null: closed), and whether it is on its way out: then it takes no room. The first drawing does not move. */
export function usePassage<T>(node: RefObject<HTMLElement | null>, wanted: T | null, side: string): { drawn: T | null; going: boolean } {
  const [kept, setKept] = useState(wanted);
  // Asked for something else: what is kept follows in the same drawing.
  if (wanted !== null && wanted !== kept) setKept(wanted);
  const open = wanted !== null;
  const was = useRef(open);
  const now = useRef(open);
  now.current = open;
  useLayoutEffect(() => {
    if (was.current === open) return;
    was.current = open;
    const passage = node.current && pass(node.current, open, side);
    if (open) return;
    const gone = () => {
      if (!now.current) setKept(null);
    };
    if (passage) passage.finished.then(gone, gone);
    else gone();
  }, [open, node, side]);
  return { drawn: wanted ?? kept, going: !open };
}

/** Lets what `node` holds fade out as its parent takes it away, by the copy it leaves (motion.ts). */
export function useLeaving(node: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const drawn = node.current;
    return () => {
      if (drawn) leaveCopy(drawn, drawn.parentElement);
    };
  }, [node]);
}

/** What stands at the right end of the bars and at the foot of the slide: it moves with the edge beside it. */
const AT_THE_EDGE = ".ks-title-ai, .ks-title-export, .ks-present, .ks-tb-pinned, .ks-stage-foot-words";
const gliding = new WeakMap<Element, Animation>();

/** Lets the ends of the bars and the words at the foot of the slide glide to their new place when `beside` (what is open beside them) changes. */
export function useEdgeGlide(root: RefObject<HTMLElement | null>, beside: string): void {
  const last = useRef<{ beside: string; before: Map<Element, DOMRect> | null }>({ beside, before: null });
  // While drawing, the page still shows them where they were, half-way through an earlier glide too.
  if (last.current.beside !== beside) {
    const parts = motionOn() && root.current ? [...root.current.querySelectorAll(AT_THE_EDGE)] : [];
    last.current = { beside, before: new Map(parts.map((part) => [part, part.getBoundingClientRect()])) };
  }
  useLayoutEffect(() => {
    const { before } = last.current;
    last.current.before = null;
    if (!before) return;
    for (const part of before.keys()) gliding.get(part)?.cancel();
    const moves = [...before].map(([part, was]) => ({ part, was, now: part.getBoundingClientRect() }));
    for (const { part, was, now } of moves) {
      const [x, y] = [was.right - now.right, was.bottom - now.bottom];
      if (now.width === 0 || was.width === 0 || Math.abs(x) + Math.abs(y) < 2) continue;
      const glide = play(part, [{ translate: `${x}px ${y}px` }, { translate: "0 0" }], { duration: slowMs(part), easing: EASE });
      if (glide) gliding.set(part, glide);
    }
  }, [beside]);
}
