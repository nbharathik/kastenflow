// FLIP for lists: when rows are added, removed, sorted or moved to another
// group, the rest slide from where they were to where they are (First, Last,
// Invert, Play) rather than jump, and a new row fades in with a small rise.
// Rows opt in with `data-flip="<key>"`; the list's element is the ref. Only
// `translate` and `opacity` change, so layout is never animated, and nothing
// moves while motion is off.
//
// "First" is read while the change is being drawn, just before the page
// changes: from where a row really is then, scrolled or half-way through an
// earlier slide, so a second change turns the rows round from where they
// stand. Only the rows in and near the view are measured, found by halving, so
// a list of thousands costs what a screenful does.

import { useLayoutEffect, useRef, type RefObject } from "react";

import { dropOf } from "./drop";

/** How long a row takes to find its place (the base step). */
const FLIP_MS = 140;
/** Where the computer asks for less motion, new rows fade in this long and nothing slides. */
const FADE_MS = 90;
/** Moves under this many pixels are not worth animating. */
const MIN_MOVE = 2;
/** Rows drawn beyond the view that are followed too: they may slide into it. */
export const NEAR = 400;
/** More rows on one screen than this (a zoomed-out board) take their places at once. */
export const FLIP_MAX_ROWS = 160;

type Spot = { x: number; y: number };

/** The rows of `list` in or near the window, by key, with where they are in it. */
function spots(list: HTMLElement): Map<string, { row: HTMLElement; at: Spot }> | null {
  const rows = list.querySelectorAll<HTMLElement>("[data-flip]:not([data-sticky])");
  const top = -NEAR;
  const bottom = window.innerHeight + NEAR;
  // The first row that reaches down into view: rows stand in the order they are drawn in.
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (rows[middle]!.getBoundingClientRect().bottom < top) low = middle + 1;
    else high = middle;
  }
  const found = new Map<string, { row: HTMLElement; at: Spot }>();
  for (let i = low; i < rows.length; i++) {
    const row = rows[i]!;
    const at = row.getBoundingClientRect();
    if (at.top > bottom) break;
    if (found.size === FLIP_MAX_ROWS) return null;
    found.set(row.dataset.flip!, { row, at: { x: at.left, y: at.top } });
  }
  // Headers that stick to the top are out of the rows' order while they do; there are few, so each is looked at.
  for (const row of list.querySelectorAll<HTMLElement>("[data-flip][data-sticky]")) {
    const at = row.getBoundingClientRect();
    if (at.bottom >= top && at.top <= bottom) found.set(row.dataset.flip!, { row, at: { x: at.left, y: at.top } });
  }
  return found;
}

/** What slides, from how far: rows that were elsewhere, and rows that are new. */
export function flipMoves(before: Map<string, Spot>, after: Map<string, Spot>): { key: string; dx: number; dy: number; fresh: boolean }[] {
  const moves: { key: string; dx: number; dy: number; fresh: boolean }[] = [];
  for (const [key, now] of after) {
    const was = before.get(key);
    if (!was) {
      moves.push({ key, dx: 0, dy: 0, fresh: true });
    } else if (Math.abs(was.x - now.x) >= MIN_MOVE || Math.abs(was.y - now.y) >= MIN_MOVE) {
      moves.push({ key, dx: was.x - now.x, dy: was.y - now.y, fresh: false });
    }
  }
  return moves;
}

const places = (found: Map<string, { at: Spot }>) => new Map([...found].map(([key, { at }]) => [key, at] as const));

/** Whether the last thing the person did was writing in a field. A list that such words narrow changes with every key, and takes its
 * places at once; a press, or a key that writes nothing (Enter in "Add a to-do"), is an action, and its rows glide. */
let writing = false;

if (typeof window !== "undefined") {
  const acts = () => void (writing = false);
  window.addEventListener("pointerdown", acts, { capture: true, passive: true });
  window.addEventListener("keydown", acts, { capture: true, passive: true });
  // It comes after its key. A box that is ticked and a choice that is made are said this way too, and write nothing.
  window.addEventListener("input", ({ target }) => void (writing = !(target instanceof HTMLSelectElement || (target instanceof HTMLInputElement && ["checkbox", "radio", "range", "color"].includes(target.type)))), { capture: true, passive: true });
}

/** The slides still running, to be ended where they are when the next begins. */
const running = new WeakMap<HTMLElement, Animation>();

/** Whether rows slide, only fade, or do neither (motion off, or the setting not read yet). */
export function motionKind(): "slide" | "fade" | null {
  const root = document.documentElement.dataset;
  if (root.motion === "on") return "slide";
  return root.motion === "off" && root.motionReduced !== undefined ? "fade" : null;
}

/** Ends the slide an element is still in: it stands where it belongs. */
export function stopSlide(el: HTMLElement): void {
  running.get(el)?.cancel();
  running.delete(el);
}

/** How far down an element is seen from where it stands, by the slide it is still in. */
export const slideOf = (el: HTMLElement): number => (running.get(el)?.playState === "running" ? parseFloat(getComputedStyle(el).translate.split(" ")[1] ?? "") || 0 : 0);

/** Runs `frames` on an element, in place of the slide it is still in. */
export function slide(el: HTMLElement, frames: Keyframe[], how: "slide" | "fade"): void {
  if (typeof el.animate !== "function") return;
  stopSlide(el);
  running.set(el, el.animate(frames, { duration: how === "fade" ? FADE_MS : FLIP_MS, easing: "cubic-bezier(0.2, 0, 0, 1)" }));
}

/** What `value` was at the last drawing, to tell what changed since: for lists where only some changes are to glide. */
export function useNow<T>(value: T): T {
  const was = useRef(value);
  useLayoutEffect(() => {
    was.current = value;
  });
  return was.current;
}

/** Slides the rows of `list` into place whenever `order` changes (their keys
 * in order, or the array they come from). The first draw is not animated, nor
 * is what changes while the person writes, and while `still` is set nothing is. */
export function useFlip(list: RefObject<HTMLElement | null>, order: unknown, still = false): void {
  const last = useRef<{ order: unknown; before: Map<string, Spot> | null }>({ order, before: null });
  // While drawing, the page still shows the rows as they were.
  if (last.current.order !== order) {
    const el = list.current;
    const moving = !still && !writing && el !== null && motionKind() !== null && typeof el.animate === "function";
    const found = moving ? spots(el) : null;
    last.current = { order, before: found && places(found) };
  }
  useLayoutEffect(() => {
    const el = list.current;
    const { before } = last.current;
    last.current.before = null;
    if (!el || !before) return;
    const how = motionKind();
    // A slide that is still running ends here, before its row's new place is read: the new one starts from where it was seen.
    for (const row of el.querySelectorAll<HTMLElement>("[data-flip]")) stopSlide(row);
    const now = spots(el);
    if (!now || !how) return;
    // What was dragged comes from where it was let go.
    for (const [key, { at }] of now) {
      const from = how === "slide" && dropOf(key, before.get(key), at);
      if (from) before.set(key, from);
    }
    // It was empty: what fills it is simply there, but for something dragged into it.
    if (before.size === 0) return;
    for (const move of flipMoves(before, places(now))) {
      if (how === "fade" && !move.fresh) continue;
      const { row } = now.get(move.key)!;
      const frames: Keyframe[] =
        how === "fade"
          ? [{ opacity: 0 }, { opacity: 1 }]
          : move.fresh
            ? [{ opacity: 0, translate: "0 4px" }, { opacity: 1, translate: "0 0" }]
            : [{ translate: `${move.dx}px ${move.dy}px` }, { translate: "0 0" }];
      slide(row, frames, how);
    }
  }, [list, order]);
}
