// A peek that changes its form (the centre, the side, the full page) goes on
// from where it was: the same words are seen in one place and then in the
// other, so what is new glides from where they stood. The page is in its new
// place at once and can be used at once; only `translate`, `scale` and
// `opacity` change on the way, and none of it where motion is off or the
// computer asks for less.

import { motionKind } from "../../lib/flip";
import { ROOM_MS } from "../../lib/room-glide";

const HOW: KeyframeAnimationOptions = { duration: ROOM_MS, easing: "cubic-bezier(0.2, 0, 0, 1)" };

/** Where a peek and the words in it are seen. */
export interface SeenPeek {
  frame: DOMRect;
  words: DOMRect;
  scrolled: number;
}

/** The frame that holds a peek's page. */
export const frameOf = (page: Element) => page.closest<HTMLElement>(".kasten-peek-side, .kasten-peek-center");

const wordsOf = (page: Element) => page.querySelector(".kasten-page-title") ?? page.querySelector(".kasten-page-body") ?? page;
const scrollerOf = (page: Element) => page.querySelector<HTMLElement>(".kasten-page-main");

/** `page` is what the peek holds, in its frame. */
export function seePeek(page: HTMLElement): SeenPeek | null {
  const frame = frameOf(page);
  if (!frame || motionKind() !== "slide" || typeof page.animate !== "function") return null;
  return { frame: frame.getBoundingClientRect(), words: wordsOf(page).getBoundingClientRect(), scrolled: scrollerOf(page)?.scrollTop ?? 0 };
}

/** `box`, which now holds the page, comes from where its words were seen. */
export function comeFrom(seen: SeenPeek, box: HTMLElement): void {
  const now = wordsOf(box).getBoundingClientRect();
  box.animate([{ translate: `${seen.words.left - now.left}px ${seen.words.top - now.top}px` }, { translate: "0 0" }], HOW);
}

/** The page a pane shows, once its text is there. */
export const shownPage = (pane: Element): HTMLElement | null =>
  [...pane.querySelectorAll<HTMLElement>("[data-scroll-root] .kasten-page")].find((page) => page.offsetParent !== null && page.querySelector(".ProseMirror") !== null) ?? null;

/** `shown` is the page, open in full in `pane`: it comes from where the peek showed it, and the peek's frame grows to the pane as it fades. */
export function growInto(seen: SeenPeek, pane: Element, shown: HTMLElement): void {
  const page = shown.closest<HTMLElement>("[data-scroll-root]")!;
  // It was seen all the time, so it does not fade in.
  for (const fade of page.getAnimations()) fade.cancel();
  const scroller = scrollerOf(page);
  if (scroller && seen.scrolled > 0 && scroller.scrollTop === 0) scroller.scrollTop = seen.scrolled;
  comeFrom(seen, page);
  const to = pane.getBoundingClientRect();
  const frame = document.createElement("div");
  frame.className = "kasten-peek-frame";
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` });
  document.body.append(frame);
  const from = seen.frame;
  const growing = frame.animate(
    [
      { translate: `${from.left - to.left}px ${from.top - to.top}px`, scale: `${from.width / to.width} ${from.height / to.height}`, opacity: 1 },
      { translate: "0 0", scale: "1 1", opacity: 0 },
    ],
    HOW,
  );
  growing.onfinish = growing.oncancel = () => frame.remove();
}
