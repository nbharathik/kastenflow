// Panels that open and close beside what is being read (the sidebar, the
// right panel, the chat at the side, a pane): what stands beside them takes
// its new place at once, laid out a single time, and is then seen to glide
// there from where it stood, in step with the panel. Only `translate`
// changes on the way. Pressed again half-way, everything turns round from
// where it is seen. Nothing moves while motion is off; where the computer
// asks for less motion the panel fades and the rest is simply in its place.
//
// What glides is found, not marked: a part that kept its width moves as one
// piece; one that became wider or narrower is looked into, so that a column
// in the middle moves half as far as the edge, and what is at the right of a
// row not at all. `data-glide="still"` keeps a part out of it (a browser
// tab's native view follows its place on the page).

import { useLayoutEffect, useRef, type RefObject } from "react";

import { motionKind } from "./flip";

/** A panel's own step (the slow token), and its fade where less motion is asked for. */
export const ROOM_MS = 200;
const FADE_MS = 90;
/** How far a panel comes from that has something else at its right (--motion-side). */
const SIDE_PX = 12;
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
/** The most that is looked at, and the most that glides: a fuller window takes its places at once. */
const MOST_SEEN = 700;
const MOST_MOVED = 160;
/** These move as they are, whatever became of their width. */
const WHOLE = ".ProseMirror, svg, canvas, button, input, textarea, iframe, video, img, table, [data-glide='whole']";

interface Edges {
  left: number;
  right: number;
}
type Places = Map<Element, Edges>;

/** Where everything in `box` that is in view is seen now. */
export function places(box: Element): Places {
  const found: Places = new Map();
  const queue: Element[] = [box];
  const bottom = window.innerHeight;
  for (let i = 0; i < queue.length && found.size < MOST_SEEN; i++) {
    for (const el of queue[i]!.children) {
      if (el.matches("[data-glide='still']")) continue;
      const at = el.getBoundingClientRect();
      if (at.width === 0 && at.height === 0) {
        // Out of sight, or without a box of its own while what it holds has one.
        if (el.firstElementChild && getComputedStyle(el).display === "contents") queue.push(el);
        continue;
      }
      if (at.bottom < 0 || at.top > bottom) continue;
      found.set(el, { left: at.left, right: at.right });
      if (!el.matches(WHOLE)) queue.push(el);
    }
  }
  return found;
}

/** The glides that still run, to be ended where the next begins. */
const running = new Map<Element, Animation>();

function endGlides(box: Element): void {
  for (const [el, glide] of running) {
    if (!box.contains(el)) continue;
    glide.cancel();
    running.delete(el);
  }
}

/** How far each part has to come, from the outside in. */
function moves(box: Element, before: Places): { el: Element; dx: number }[] | null {
  const found: { el: Element; dx: number }[] = [];
  /** What is still to be looked into, with how far it is moved already by what it is in. */
  const queue: { el: Element; by: number }[] = [{ el: box, by: 0 }];
  for (let i = 0; i < queue.length; i++) {
    const { by } = queue[i]!;
    for (const el of queue[i]!.el.children) {
      const was = before.get(el);
      if (!was) {
        if (el.firstElementChild && !el.matches("[data-glide='still']") && getComputedStyle(el).display === "contents") queue.push({ el, by });
        continue;
      }
      const now = el.getBoundingClientRect();
      const left = was.left - now.left;
      const right = was.right - now.right;
      if (Math.abs(left) < 1 && Math.abs(right) < 1 && by === 0) continue;
      const same = Math.abs(left - right) < 1;
      let dx = left;
      if (!same && !el.matches(WHOLE) && el.firstElementChild) {
        // What scrolls cuts off what is in it, so it goes with its own edge, and what is in it comes the rest of the way.
        const scrolls = /auto|scroll|hidden|clip/.test(getComputedStyle(el).overflowX);
        queue.push({ el, by: scrolls ? left : by });
        if (!scrolls) continue;
      } else if (!same) {
        const align = getComputedStyle(el).textAlign;
        dx = align === "center" ? (left + right) / 2 : align === "right" || align === "end" ? right : left;
      }
      if (Math.abs(dx - by) < 1) continue;
      if (found.length === MOST_MOVED) return null;
      found.push({ el, dx: dx - by });
    }
  }
  return found;
}

const marked = new WeakMap<Element, ReturnType<typeof setTimeout>>();

/** `data-gliding` while things move in `box`: what goes over its edge is cut off there (motion.css). */
function markGliding(box: Element): void {
  box.toggleAttribute("data-gliding", true);
  clearTimeout(marked.get(box));
  marked.set(box, setTimeout(() => box.removeAttribute("data-gliding"), ROOM_MS + 40));
}

/** Lets what is in `box` glide from where `before` saw it. */
export function glideRoom(box: Element, before: Places, ms = ROOM_MS): void {
  // Ended first, so that every place is read as it will be.
  endGlides(box);
  if (motionKind() !== "slide" || typeof box.animate !== "function") return;
  markGliding(box);
  for (const { el, dx } of moves(box, before) ?? []) {
    // Added to a place the part has by its own styles.
    const glide = el.animate([{ translate: `${dx}px 0` }, { translate: "0 0" }], { duration: ms, easing: EASE, composite: "add" });
    running.set(el, glide);
    glide.onfinish = () => running.get(el) === glide && running.delete(el);
  }
}

const seenIn = (box: Element | null | undefined) => (box && motionKind() === "slide" ? places(box) : null);

/** Lets what is in `box` glide whenever `key` changes. `pace` is the panel that a transition moves: turned round half-way that takes less time, and so does the glide. */
export function useRoomGlide(box: RefObject<Element | null>, key: unknown, pace?: () => Element | null): void {
  const last = useRef<{ key: unknown; before: Places | null }>({ key, before: null });
  // While drawing, the window still shows everything as it was.
  if (last.current.key !== key) last.current = { key, before: seenIn(box.current) };
  useLayoutEffect(() => {
    const { before } = last.current;
    last.current.before = null;
    if (!box.current || !before) return;
    const way = pace?.()?.getAnimations().find((one) => one instanceof CSSTransition && one.transitionProperty === "translate");
    glideRoom(box.current, before, Number(way?.effect?.getComputedTiming().duration ?? ROOM_MS));
    // How the pace is found does not matter to when.
  }, [box, key]);
}

/** The way each panel is on, or has gone out by. */
const panels = new WeakMap<Element, Animation>();

/** Slides a panel in from the right edge of its room, or out to it, from where it is seen; answers how long that takes. */
function slidePanel(room: Element, panel: HTMLElement, open: boolean, seen: number | null): number {
  const how = motionKind();
  panels.get(panel)?.cancel();
  panels.delete(panel);
  if (!how || typeof panel.animate !== "function") return 0;
  const at = panel.getBoundingClientRect();
  if (at.width === 0) return 0;
  // Something else at its right: it may not slide over that, and only comes from a little to the side.
  const far = room.getBoundingClientRect().right - at.right > 1 ? SIDE_PX : at.width;
  const from = Math.max(0, Math.min(far, seen === null ? (open ? far : 0) : seen - at.left));
  const to = open ? 0 : far;
  const ms = how === "fade" ? FADE_MS : Math.round(ROOM_MS * Math.max(0.3, Math.abs(from - to) / far));
  const faded = how === "fade" || far !== at.width;
  const frame = (x: number, shown: boolean): Keyframe => ({ ...(how === "slide" && { translate: `${x}px 0` }), ...(faded && { opacity: shown ? 1 : 0 }) });
  panels.set(panel, panel.animate([frame(from, !open), frame(to, open)], { duration: ms, easing: EASE, fill: open ? "none" : "forwards" }));
  return ms;
}

/** A panel at the right of `room` that stays drawn for its way out (lib/presence.ts): it slides, and the room beside it glides in step.
 * `panel` is asked for after it is drawn; one that `comes` slides in the first time too. Closing, its styles take it out of the room's layout and leave it where it was. */
export function useSidePanel(room: () => HTMLElement | null, panel: () => HTMLElement | null, open: boolean, comes = false): void {
  const last = useRef<{ open: boolean; before: Places | null; seen: number | null } | null>(null);
  // A panel that comes with the page it belongs to is simply there.
  last.current ??= { open: open && !comes, before: null, seen: null };
  if (last.current.open !== open) {
    const box = motionKind() ? room() : null;
    const at = box && panel()?.getBoundingClientRect();
    last.current = { open, before: box ? (seenIn(box) ?? new Map()) : null, seen: at && at.width > 0 ? at.left : null };
  }
  useLayoutEffect(() => {
    const { before, seen } = last.current!;
    last.current!.before = null;
    const box = room();
    const el = panel();
    if (!before || !box) return;
    // The panel has its own way; what is in it goes with it.
    if (el) before.delete(el);
    // Ended first, so that the panel's place is read as it will be.
    endGlides(box);
    const ms = el ? slidePanel(box, el, open, seen) : ROOM_MS;
    glideRoom(box, before, ms || ROOM_MS);
    // The two are only asked when the panel opens or closes.
  }, [open]);
}

/** What the panes share with the columns beside them (AppShell). */
export const windowRoom = (): HTMLElement | null => document.querySelector<HTMLElement>("[data-window-room]");

/** For a column that is on the page only while it is open: the room glides as it comes and as it goes. */
export function useTakesRoom(column: RefObject<HTMLElement | null>): void {
  const first = useRef<Places | null | undefined>(undefined);
  const room = windowRoom;
  if (first.current === undefined) first.current = seenIn(room());
  useLayoutEffect(() => {
    const el = column.current;
    const box = room();
    if (first.current && box && el) {
      const ms = slidePanel(box, el, true, null);
      glideRoom(box, first.current, ms || ROOM_MS);
    }
    first.current = null;
    return () => {
      // The window still shows the column; a moment later it is gone.
      const before = seenIn(room());
      queueMicrotask(() => {
        const now = room();
        if (before && now && !el?.isConnected) glideRoom(now, before);
      });
    };
  }, [column]);
}
