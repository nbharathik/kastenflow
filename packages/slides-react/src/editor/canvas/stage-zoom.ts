// Zooming the slide: a wheel or a pinch zooms continuously about the pointer, and any other zoom (the menu, a key, Fit, 100%)
// glides there, keeping the place the person is looking at where it is. The slide is laid out at the new size at once (one
// drawing) and the browser moves it from the old size to the new one with a transform, so no step of the glide draws anything.

import { wheelZoomFactor } from "@kasten-slides/canvas";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

import { EASE, motionOn, play, slowMs } from "../motion.ts";
import type { EditorUi } from "../ui-state.ts";

interface Look {
  /** Where the page was in the window, and how big it was drawn. */
  rect: DOMRect;
  zoom: number;
  /** What was asked for: "fit", or a number. A change of this is the person zooming; a change of "fit" alone is the window being resized. */
  request: "fit" | number;
}

/** The size a wheel notch or a pinch step means: a pinch arrives in small steps, a notch in about a hundred. */
export function wheelFactor(deltaY: number, deltaMode: number): number {
  const unit = deltaMode === 1 ? 16 : deltaMode === 2 ? 400 : 1;
  const delta = deltaY * unit;
  return wheelZoomFactor(delta, Math.abs(delta) < 50);
}

/**
 * How far the stage must scroll for the slide point that was under `about` to stay there: where the page's top left is now,
 * less where it must be so that `slide` (in slide units) lands on `about` at the new `zoom`.
 */
export function scrollFor(now: { left: number; top: number }, about: { x: number; y: number }, slide: { x: number; y: number }, zoom: number): { dx: number; dy: number } {
  return { dx: now.left - (about.x - slide.x * zoom), dy: now.top - (about.y - slide.y * zoom) };
}

interface Options {
  stage: RefObject<HTMLElement | null>;
  page: RefObject<HTMLElement | null>;
  ui: EditorUi;
  /** The zoom the slide is drawn at, and what was asked for. */
  zoom: number;
  request: "fit" | number;
  /** What stands beside the stage. When a part of it opens or closes, the slide glides to its new place and size. */
  beside: string;
  /** The stage's size, for the places the page sits in when the window changes. */
  room: { w: number; h: number };
}

/** How long after something beside the stage opened or closed a new size is still its doing (a part that loads takes its room late). */
const SOON = 300;

/** Where a page whose place is `rect` is seen while a glide is under way, and the zoom it seems to have. */
function seenAt(el: HTMLElement, look: Look): Look {
  const { a, e, f } = new DOMMatrixReadOnly(getComputedStyle(el).transform);
  const { left, top, width, height } = look.rect;
  return { ...look, rect: new DOMRect(left + e, top + f, width * a, height * a), zoom: look.zoom * a };
}

/** A box of the size of `was` about the middle of `now`. */
const about = (now: DOMRect, was: DOMRect): DOMRect => new DOMRect(now.left + (now.width - was.width) / 2, now.top + (now.height - was.height) / 2, was.width, was.height);

/** The last glide of each stage. */
const latest = new WeakMap<HTMLElement, Animation>();

/** Moves the page from where it was seen to where it is now; null when it stays, or nothing moves. */
function glideFrom(area: HTMLElement, el: HTMLElement, was: DOMRect, now: DOMRect): Animation | null {
  const scale = was.width / now.width;
  const x = was.left - now.left;
  const y = was.top - now.top;
  // A page that has no size (not drawn yet, or no layout to measure) has nowhere to glide from.
  if (!motionOn() || !Number.isFinite(scale) || scale <= 0) return null;
  if (Math.abs(scale - 1) < 0.002 && Math.abs(x) < 1 && Math.abs(y) < 1) return null;
  const duration = slowMs(el);
  if (duration <= 0) return null;
  const frames = [
    { transformOrigin: "0 0", transform: `translate(${x}px, ${y}px) scale(${scale})` },
    { transformOrigin: "0 0", transform: "translate(0px, 0px) scale(1)" },
  ];
  // Seen larger than it will be, the page must not call for scroll bars it does not need when it has arrived: they would take room from it. To
  // the sides it is not cut off either: what comes there goes over it (chrome/usePassage.ts).
  const fits = area.scrollWidth <= area.clientWidth && area.scrollHeight <= area.clientHeight;
  const glide = play(el, frames, { duration, easing: EASE });
  const spread = (on: boolean) => Object.assign(area.style, { overflow: on ? "visible" : "", clipPath: on ? "inset(0 -100vw)" : "" });
  spread(glide !== null && fits);
  if (!glide) return null;
  latest.set(area, glide);
  // One that was turned round leaves the stage to the next.
  const free = () => {
    if (latest.get(area) === glide) spread(false);
  };
  glide.finished.then(free, free);
  return glide;
}

/** What a canvas can ask of its zoom motion. */
export interface StageZoom {
  /** Ends a glide that is under way, at once, with the slide where it is going: a press that comes mid-glide takes it where it will be. */
  settle(): void;
}

export function useStageZoom({ stage, page, ui, zoom, request, room, beside }: Options): StageZoom {
  // A wheel with Ctrl, or a pinch, zooms about the pointer. The listener is not passive: the browser's own zoom must not follow.
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      ui.zoomBy(wheelFactor(event.deltaY, event.deltaMode), { x: event.clientX, y: event.clientY });
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [stage, ui]);

  const last = useRef<Look | null>(null);
  const running = useRef<Animation | null>(null);
  const moved = useRef({ beside, at: -Infinity });
  const settle = useRef<StageZoom>({
    settle() {
      running.current?.finish();
      running.current = null;
    },
  });
  useLayoutEffect(() => {
    const el = page.current;
    const area = stage.current;
    if (!el || !area) return;
    if (moved.current.beside !== beside) moved.current = { beside, at: performance.now() };
    // Half-way through a glide the next one starts from where the slide is seen.
    const before = last.current && running.current?.playState === "running" ? seenAt(el, last.current) : last.current;
    running.current?.cancel();
    running.current = null;
    const rect = el.getBoundingClientRect();
    last.current = { rect, zoom, request };
    // The first drawing, and a "fit" that follows the window, have nothing to glide from.
    if (!before) return;
    if (before.request === request) {
      // A panel of the window opens or closes, and moves the slide's room itself (`data-gliding`): only the size is left to change, about its middle.
      const from = area.closest("[data-gliding]") ? about(rect, before.rect) : performance.now() - moved.current.at < SOON ? before.rect : null;
      if (from) running.current = glideFrom(area, el, from, rect);
      return;
    }
    const how = ui.takeZoomIntent();
    const space = area.getBoundingClientRect();
    const place = how.about ?? { x: space.left + space.width / 2, y: space.top + space.height / 2 };
    // The place on the slide that was under `place` stays under it (or goes to `to`, when it is carried): the stage scrolls by what the new size moved it.
    const slide = { x: (place.x - before.rect.left) / before.zoom, y: (place.y - before.rect.top) / before.zoom };
    const { dx, dy } = scrollFor(rect, how.to ?? place, slide, zoom);
    area.scrollLeft += dx;
    area.scrollTop += dy;
    const after = el.getBoundingClientRect();
    last.current = { rect: after, zoom, request };
    if (!how.instant) running.current = glideFrom(area, el, before.rect, after);
  }, [zoom, request, room.w, room.h, beside]);

  // Where the page is changes as the stage scrolls: what a zoom starts from must be where it is.
  useEffect(() => {
    const area = stage.current;
    const el = page.current;
    if (!area || !el) return;
    const follow = () => {
      if (last.current && running.current?.playState !== "running") last.current = { ...last.current, rect: el.getBoundingClientRect() };
    };
    area.addEventListener("scroll", follow, { passive: true });
    return () => area.removeEventListener("scroll", follow);
  }, [stage, page]);
  return settle.current;
}
