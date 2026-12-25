// What stands below a block that folds or unfolds glides to its new place
// instead of jumping. The page is laid out once: only `translate` and
// `opacity` change, and a second press turns everything round from where it is
// seen. Nothing waits for it, and with less motion the page just changes.

import { motionMs } from "../../../../lib/motion";

const GLIDE_MS = 140;
/** Drawn this far below the window is followed too: it may come into view. */
const NEAR = 900;
/** More blocks than this in and near one screen take their places at once. */
const MOST = 120;

const running = new WeakMap<Element, Animation>();

/** Everything drawn after `block`, beside it and beside each block around it, down to the page's scrolling area. */
function below(block: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = [];
  for (let at: Element | null = block; at && !at.classList.contains("kasten-page-main"); at = at.parentElement) {
    for (let next = at.nextElementSibling; next; next = next.nextElementSibling) {
      if (!(next instanceof HTMLElement)) continue;
      // The handle and the toolbars float: they stand in no order.
      if (getComputedStyle(next).position === "absolute") continue;
      if (next.getBoundingClientRect().top > window.innerHeight + NEAR) break;
      found.push(next);
      if (found.length > MOST) return [];
    }
  }
  return found;
}

function play(el: HTMLElement, frames: Keyframe[], ms: number): void {
  running.set(el, el.animate(frames, { duration: ms, easing: "cubic-bezier(0.2, 0, 0, 1)" }));
}

/** Makes `change`, which folds or unfolds `block`, and lets what is under it glide to where it is then. `inside` are the lines that came to light. */
export function glide(block: HTMLElement | null, change: () => void, inside: () => readonly Element[]): void {
  const ms = motionMs(GLIDE_MS);
  if (!block || ms === 0 || typeof block.animate !== "function") return change();
  const rows = below(block).map((el) => ({ el, was: el.getBoundingClientRect().top }));
  change();
  for (const { el } of rows) running.get(el)?.cancel();
  const moved = rows.map(({ el, was }) => ({ el, by: was - el.getBoundingClientRect().top }));
  for (const { el, by } of moved) if (Math.abs(by) >= 1) play(el, [{ translate: `0 ${by}px` }, { translate: "0 0" }], ms);
  for (const el of inside()) if (el instanceof HTMLElement) play(el, [{ opacity: 0 }, { opacity: 1 }], ms);
}
