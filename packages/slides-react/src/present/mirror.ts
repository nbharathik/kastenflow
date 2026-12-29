// The presenter's mouse on the audience's screen: while it is over the slide in the presenter's view, the show draws a pointer
// at the same place, and a click there is a click here (a link, a picture to zoom in on). Places travel as fractions of the slide,
// so the two windows may be any size.

import type { LaserAt } from "./ink/model.ts";

export interface Mirror {
  /** The mouse is here on the slide, or has left it (null). */
  move(at: LaserAt | null): void;
  click(at: LaserAt): void;
}

interface Pointed {
  clientX: number;
  clientY: number;
  currentTarget: EventTarget & Element;
}

/** Controls that act in the presenter's view and reach the show on their own (a video's play button): not clicked a second time. */
const OWN_CONTROLS = "video, audio, iframe, button, input, select, textarea";

/** The place of the pointer on a slide, as shares of its width and height; null for one that has no size. */
export function placeOf(event: Pointed, slide: string, over: Element = event.currentTarget): LaserAt | null {
  const box = over.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return null;
  const within = (value: number) => Math.min(Math.max(value, 0), 1);
  return { slide, x: within((event.clientX - box.left) / box.width), y: within((event.clientY - box.top) / box.height) };
}

/** What the presenter's slide listens for. `busy` says the pen or the laser is in hand: the mouse is theirs then. */
export function mirrorHandlers(mirror: Mirror, slide: string, busy: () => boolean) {
  return {
    onPointerMove: (event: Pointed) => mirror.move(busy() ? null : placeOf(event, slide)),
    onPointerLeave: () => mirror.move(null),
    onClickCapture: (event: Pointed & { target: EventTarget; preventDefault(): void }) => {
      if (busy()) return;
      const target = event.target as Element;
      if (target.closest(OWN_CONTROLS)) return;
      // A link opens on the audience's screen, not in the presenter's window.
      if (target.closest("a")) event.preventDefault();
      const at = placeOf(event, slide);
      if (at) mirror.click(at);
    },
  };
}

/**
 * What a picture shown large in the presenter's view listens for. While a picture is large on both screens, places are
 * fractions of the picture, so the show draws the pointer over its own large copy.
 */
export function pictureHandlers(mirror: Mirror, slide: string) {
  return {
    onPointerMove: (event: Pointed) => {
      const picture = event.currentTarget.querySelector("img");
      // Off the picture (on the dark around it) there is nothing to point at.
      mirror.move(picture && isInside(event, picture) ? placeOf(event, slide, picture) : null);
    },
    onPointerLeave: () => mirror.move(null),
  };
}

function isInside(event: Pointed, over: Element): boolean {
  const box = over.getBoundingClientRect();
  return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
}

const ARROW = '<svg viewBox="0 0 16 22" aria-hidden="true"><path d="M1 1v17l4.4-4.2 2.9 7 3.1-1.3-2.9-6.8H15z" fill="#fff" stroke="#000" stroke-width="1.3" stroke-linejoin="round"/></svg>';

/** The place on this screen of a place on the slide that is up (or on the picture shown large over it), or null with neither. */
function onScreen(reveal: Element, at: LaserAt): { x: number; y: number } | null {
  const slide = hostOf(reveal).querySelector(".ks-show-lightbox .ks-show-lightbox-box") ?? reveal.querySelector(".slides section.present > .ks-show-slide");
  if (!slide) return null;
  const box = slide.getBoundingClientRect();
  return { x: box.left + at.x * box.width, y: box.top + at.y * box.height };
}

const hostOf = (reveal: Element): Element => reveal.closest(".ks-show") ?? reveal;

/** Draws the presenter's pointer on the show, or takes it away (null). */
export function showPointer(reveal: Element | null, at: LaserAt | null): void {
  if (!reveal) return;
  const host = hostOf(reveal);
  let pointer = host.querySelector<HTMLElement>(":scope > .ks-show-pointer");
  const place = at ? onScreen(reveal, at) : null;
  if (!place) {
    pointer?.remove();
    return;
  }
  if (!pointer) {
    pointer = host.ownerDocument.createElement("div");
    pointer.className = "ks-show-pointer";
    pointer.innerHTML = ARROW;
    host.append(pointer);
  }
  pointer.style.transform = `translate(${place.x}px, ${place.y}px)`;
}

/** Clicks what is under that place on the show: the slide, or a picture shown large over it. */
export function clickShow(reveal: Element | null, at: LaserAt): void {
  if (!reveal) return;
  const place = onScreen(reveal, at);
  if (!place) return;
  const doc = reveal.ownerDocument;
  const found = doc.elementFromPoint(place.x, place.y);
  // The show's own toolbar and menus are not part of the slide.
  if (!found || !(reveal.contains(found) || found.closest(".ks-show-lightbox"))) return;
  found.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: place.x, clientY: place.y }));
}

/** Shows a picture of the slide that is up large on the show (as a click on it would), or puts the one shown away (null). */
export function zoomShow(reveal: Element | null, element: string | null): void {
  if (!reveal) return;
  const shown = hostOf(reveal).querySelector<HTMLElement>(".ks-show-lightbox");
  if (element === null) {
    shown?.click();
    return;
  }
  if (shown) return;
  const picture = reveal.querySelector<HTMLElement>(`.slides section.present [data-el="${CSS.escape(element)}"] img.ks-image-pic`);
  picture?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
}

/** The element id of the picture the show has up large, or null. */
export const zoomedOn = (reveal: Element | null): string | null => (reveal ? (hostOf(reveal).querySelector<HTMLElement>(".ks-show-lightbox")?.dataset.picture ?? null) : null);

/** Tells `told` each time the show shows a picture large or puts it away. Returns how to stop. */
export function watchZoom(reveal: Element | null, told: (element: string | null) => void): () => void {
  if (!reveal) return () => {};
  const host = hostOf(reveal);
  const heard = (event: Event) => told((event as CustomEvent<string | null>).detail ?? null);
  host.addEventListener("ks-show-zoom", heard);
  return () => host.removeEventListener("ks-show-zoom", heard);
}
