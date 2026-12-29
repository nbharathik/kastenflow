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
// tab's native view follows its place on the page). `data-glide="share"` is
// for a grid whose columns share its width (the calendar's days): moved, they
// would jump to their new width and leave an empty strip, so its width really
// changes step by step, and with it that of every column.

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
/** These change their width on the way. */
const SHARES = "[data-glide='share']";

/** A window of its own over what is beside it: what is in it goes with its left edge, and it is as wide as it was until all stands. */
const OWN_EDGE = /auto|scroll|hidden|clip/;
/** What is lower than this and cuts off its text (a name in a row) is not held as wide as it was. */
const LOWEST_HELD = 60;
/** Boxes that are held as well though they are low: their ground is seen from edge to edge. */
const GROUND = ".kasten-pane, .kasten-tabs, .kasten-page-cover";

/** Whether a box draws something itself: with only what is in it moved, its ground and its edge would be seen to jump. */
const draws = (style: CSSStyleDeclaration): boolean =>
  !/^(|none|transparent|rgba\(0, 0, 0, 0\))$/.test(style.backgroundColor) ||
  !/^(|none)$/.test(style.backgroundImage) ||
  !/^(|none)$/.test(style.boxShadow) ||
  parseFloat(style.borderLeftWidth) > 0 ||
  parseFloat(style.borderRightWidth) > 0;

interface Edges {
  left: number;
  right: number;
  top: number;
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
      found.set(el, { left: at.left, right: at.right, top: at.top });
      if (!el.matches(`${WHOLE}, ${SHARES}`)) queue.push(el);
    }
  }
  return found;
}

const FRAME_MS = 16;
const starting = new Set<Animation>();

/** Drawing a page for the first time can take several frames, and the clock of a motion runs on meanwhile: seen would be a jump and then
 * the rest. In its first frames a motion is put back to where the next step belongs. All that start together stay in step. */
export function startEven(...motions: Animation[]): void {
  if (starting.size === 0) {
    let frames = 0;
    let last = 0;
    const look = () => {
      const at = Math.max(0, ...[...starting].map((one) => Number(one.currentTime) || 0));
      const late = at - last - FRAME_MS;
      const lost = late > FRAME_MS / 2;
      if (lost) {
        for (const one of starting) if (one.playState === "running") one.currentTime = Math.max(0, Number(one.currentTime) - late);
      }
      last = lost ? at - late : at;
      if (++frames < 5) requestAnimationFrame(look);
      else starting.clear();
    };
    requestAnimationFrame(look);
  }
  for (const one of motions) starting.add(one);
}

/** The glides that still run, to be ended where the next begins. */
const running = new Map<Element, Animation>();

function endGlides(box: Element): void {
  for (const [el, glide] of running) {
    if (!box.contains(el)) continue;
    glide.cancel();
    running.delete(el);
  }
  letGo(box);
}

/** What is held as wide as it was, with its own styles. */
const held = new Map<HTMLElement, { margin: string; padding: string; width: string }>();

function letOne(el: HTMLElement): void {
  const own = held.get(el)!;
  el.style.marginRight = own.margin;
  el.style.paddingRight = own.padding;
  el.style.width = own.width;
  held.delete(el);
}

function letGo(box: Element): void {
  for (const el of [...held.keys()]) if (box.contains(el)) letOne(el);
}

/** Keeps boxes that became narrower and cut off what goes over their edge as wide as they were seen, so that no empty strip shows before
 * the panel is there. Their content keeps its new width: only the edge they cut at is further to the right. */
function hold(boxes: { el: HTMLElement; by: number }[]): void {
  const inner = (el: HTMLElement) => {
    const { paddingLeft, paddingRight } = getComputedStyle(el);
    return el.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
  };
  const own = boxes.map(({ el, by }) => ({ el, by, outer: el.offsetWidth, width: inner(el), margin: parseFloat(getComputedStyle(el).marginRight) || 0, padding: parseFloat(getComputedStyle(el).paddingRight) || 0 }));
  for (const { el, by, margin, padding } of own) {
    held.set(el, { margin: el.style.marginRight, padding: el.style.paddingRight, width: el.style.width });
    el.style.marginRight = `${margin - by}px`;
    el.style.paddingRight = `${padding + by}px`;
  }
  // A panel has its width from its own styles: that is made wider too. Any other box would lay out its content anew: not that one.
  const other = () => own.filter(({ el, width }) => Math.abs(inner(el) - width) > 1);
  for (const { el, by, outer } of other()) el.style.width = `${outer + by}px`;
  for (const { el } of other()) letOne(el);
}

/** Whether what is in `el` can go to another line when there is less room. */
const wraps = (el: Element): boolean => {
  const { display, flexWrap } = getComputedStyle(el);
  return display.includes("grid") || (display.includes("flex") && flexWrap === "wrap");
};

interface Move {
  el: Element;
  dx: number;
  /** How much wider it was: its width changes on the way. */
  wider?: number;
  /** It stands in another line now: it fades in there, for it would cross the others on its way. */
  anew?: true;
}

/** How far each part has to come, from the outside in, and what has to stay as wide as it was meanwhile. */
function moves(box: Element, before: Places): { found: Move[]; wide: { el: HTMLElement; by: number }[] } | null {
  const found: Move[] = [];
  const wide: { el: HTMLElement; by: number }[] = [];
  /** What is still to be looked into, with how far it is moved already by what it is in. */
  const queue: { el: Element; by: number }[] = [{ el: box, by: 0 }];
  for (let i = 0; i < queue.length; i++) {
    const { el: parent, by } = queue[i]!;
    const parentWas = before.get(parent);
    const drop = parentWas && wraps(parent) ? parentWas.top - parent.getBoundingClientRect().top : null;
    for (const el of parent.children) {
      const was = before.get(el);
      if (!was) {
        if (el.firstElementChild && !el.matches("[data-glide='still']") && getComputedStyle(el).display === "contents") queue.push({ el, by });
        continue;
      }
      const now = el.getBoundingClientRect();
      const left = was.left - now.left;
      const right = was.right - now.right;
      if (Math.abs(left) < 1 && Math.abs(right) < 1 && by === 0) continue;
      if (drop !== null && Math.abs(was.top - now.top - drop) > 8) {
        if (found.length === MOST_MOVED) return null;
        found.push({ el, dx: 0, anew: true });
        continue;
      }
      const same = Math.abs(left - right) < 1;
      if (!same && el.matches(SHARES)) {
        if (found.length === MOST_MOVED) return null;
        found.push({ el, dx: left - by, wider: right - left });
        continue;
      }
      let dx = left;
      if (!same && !el.matches(WHOLE) && (el.firstElementChild || el.matches(GROUND))) {
        // What scrolls cuts off what is in it, and what has a ground shows where it ends: it goes with its own edge, and what is in it
        // comes the rest of the way.
        const style = getComputedStyle(el);
        const scrolls = el.matches(GROUND) || OWN_EDGE.test(style.overflowX) || draws(style);
        if (scrolls && right - left > 1 && (now.height > LOWEST_HELD || el.matches(GROUND))) wide.push({ el: el as HTMLElement, by: right - left });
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
  return { found, wide };
}

const marked = new WeakMap<Element, ReturnType<typeof setTimeout>>();

/** `data-gliding` while things move in `box`: what goes over its edge is cut off there (motion.css). */
function markGliding(box: Element): void {
  box.toggleAttribute("data-gliding", true);
  clearTimeout(marked.get(box));
  marked.set(box, setTimeout(() => {
    box.removeAttribute("data-gliding");
    letGo(box);
  }, ROOM_MS + 40));
}

/** Lets what is in `box` glide from where `before` saw it. */
export function glideRoom(box: Element, before: Places, ms = ROOM_MS): void {
  // Ended first, so that every place is read as it will be.
  endGlides(box);
  if (motionKind() !== "slide" || typeof box.animate !== "function") return;
  markGliding(box);
  const now = moves(box, before);
  if (!now) return;
  hold(now.wide);
  for (const { el, dx, wider, anew } of now.found) {
    // Added to a place, and a margin, the part has by its own styles.
    const from: Keyframe = { translate: `${dx}px 0`, ...(wider !== undefined && { marginRight: `${-wider}px` }) };
    const to: Keyframe = { translate: "0 0", ...(wider !== undefined && { marginRight: "0px" }) };
    const glide = anew ? el.animate([{ opacity: 0 }, {}], { duration: ms, easing: EASE }) : el.animate([from, to], { duration: ms, easing: EASE, composite: "add" });
    running.set(el, glide);
    startEven(glide);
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
    if (way) startEven(way);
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
  const way = panel.animate([frame(from, !open), frame(to, open)], { duration: ms, easing: EASE, fill: open ? "none" : "forwards" });
  panels.set(panel, way);
  startEven(way);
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

/** Its code loaded only now: the panel takes the place that was kept for it. On its way in it goes on from there; later it fades in. */
export function useTakesOver(holder: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    if (!holder.current || typeof MutationObserver !== "function") return;
    const watch = new MutationObserver((changes) => {
      const gone = changes.flatMap((one) => [...one.removedNodes]).find((node): node is HTMLElement => node instanceof HTMLElement);
      const come = holder.current?.firstElementChild;
      const how = motionKind();
      if (!gone || !(come instanceof HTMLElement) || !how || typeof come.animate !== "function") return;
      const way = panels.get(gone);
      if (way?.playState !== "running" || !(way.effect instanceof KeyframeEffect)) return void come.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: EASE });
      const on = come.animate(way.effect.getKeyframes(), way.effect.getTiming());
      on.currentTime = way.currentTime;
      panels.set(come, on);
    });
    watch.observe(holder.current, { childList: true });
    return () => watch.disconnect();
  }, [holder]);
}

/** What the panes share with the columns beside them (AppShell). */
export const windowRoom = (): HTMLElement | null => document.querySelector<HTMLElement>("[data-window-room]");

/** For a column that is on the page only while it is open: the room glides as it comes and as it goes. `room` answers null when nothing is to move, as
 * for a column that comes with its view. */
export function useTakesRoom(column: RefObject<HTMLElement | null>, room: () => HTMLElement | null = windowRoom): void {
  const first = useRef<Places | null | undefined>(undefined);
  if (first.current === undefined) first.current = seenIn(room());
  const asked = useRef(room);
  asked.current = room;
  useLayoutEffect(() => {
    const el = column.current;
    const box = asked.current();
    if (first.current && box && el) {
      const ms = slidePanel(box, el, true, null);
      glideRoom(box, first.current, ms || ROOM_MS);
    }
    first.current = null;
    return () => {
      // The window still shows the column; a moment later it is gone.
      const now = asked.current();
      const before = seenIn(now);
      queueMicrotask(() => {
        if (before && now?.isConnected && !el?.isConnected) glideRoom(now, before);
      });
    };
  }, [column]);
}
