// The end of a drag. A copy that followed the pointer glides the last bit to
// where the thing now stands, and is then gone (settleCopy). Where the browser
// carried the picture itself, there is no copy to glide: the list is told
// where the thing was let go (droppedAt), and its row slides from there
// instead of from its old place (flip.ts).

import { motionMs } from "./motion";

const SETTLE_MS = 140;
/** A drop whose list has not changed by then changed nothing, or was refused. */
const WAIT_MS = 1500;

interface Spot {
  x: number;
  y: number;
}

let dropped: { key: string; at: Partial<Spot>; until: number } | null = null;

/** The row `key` (its `data-flip`) was let go here: what is left out of `at` stays as the row has it. */
export function droppedAt(key: string, at: Partial<Spot>): void {
  dropped = { key, at, until: performance.now() + WAIT_MS };
}

/** Where a row that has just found its place was let go, told once: `was` is where it stood, `now` where it stands. */
export function dropOf(key: string, was: Spot | undefined, now: Spot): Spot | null {
  if (dropped?.key !== key) return null;
  if (performance.now() > dropped.until) {
    dropped = null;
    return null;
  }
  // Another list that shows it too, and has not moved it.
  if (was && Math.abs(was.x - now.x) < 1 && Math.abs(was.y - now.y) < 1) return null;
  const { at } = dropped;
  dropped = null;
  return { x: at.x ?? now.x, y: at.y ?? now.y };
}

/** Glides a carried `copy` from `from` (where what it shows is seen) to `to`, then takes it away and calls `done`,
 * which happens once. Returns what ends it at once: the next press does not wait for it. */
export function settleCopy(copy: HTMLElement, from: Spot, to: Spot | null, done: () => void = () => {}): () => void {
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    copy.remove();
    done();
  };
  const ms = motionMs(SETTLE_MS);
  if (!to || ms === 0 || typeof copy.animate !== "function") {
    end();
    return end;
  }
  copy.dataset.settling = "";
  const glide = copy.animate([{ translate: "0 0" }, { translate: `${to.x - from.x}px ${to.y - from.y}px` }], { duration: ms, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards" });
  glide.onfinish = end;
  glide.oncancel = end;
  return end;
}

/** The corner of a box, as a spot. */
export const cornerOf = (el: Element): Spot => {
  const { left, top } = el.getBoundingClientRect();
  return { x: left, y: top };
};
