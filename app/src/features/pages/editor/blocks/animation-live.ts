// An animation where a page shows it: its still at once, as any picture, and the living thing in the same place once it is near
// the part of the page that is seen. The window draws that (LinkProvider.mountAnimation); how many run at once it decides itself.

import "./animation-block.css";

import { isAnimationPath } from "@kasten-slides/animation/file";
import type { Ctx } from "@milkdown/kit/ctx";

import { linksOf, type AnimationMount } from "../links";
import { el } from "../ui/dom";
import { freshHost } from "./embed-host";

/** How far outside the page's window one is made ready, in pixels. */
const NEAR = 500;
/** The width of a picture whose file has not told it yet. */
const USUAL_WIDTH = 960;

/** Whether a picture's link is to an animation; a web address never is one of the vault. */
export const isAnimationLink = (src: string): boolean => !/^[a-z][a-z0-9+.-]*:/i.test(src) && isAnimationPath(src);

/** What the page scrolls in: the margin of an observer counts from there. */
function scrollerOf(node: HTMLElement): HTMLElement | null {
  for (let at = node.parentElement; at && at !== document.body; at = at.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  }
  return null;
}

/** Calls `then` once, when `node` comes near what is seen; returns how to stop waiting. */
function whenNear(node: HTMLElement, then: () => void): () => void {
  if (typeof IntersectionObserver === "undefined") {
    then();
    return () => {};
  }
  let watcher: IntersectionObserver | null = null;
  // The block is put into the page after it is made, and only there has it something to scroll in.
  const frame = requestAnimationFrame(() => {
    watcher = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        watcher?.disconnect();
        then();
      },
      { root: scrollerOf(node), rootMargin: `${NEAR}px 0px` },
    );
    watcher.observe(node);
  });
  return () => {
    cancelAnimationFrame(frame);
    watcher?.disconnect();
  };
}

export class LivingPicture {
  readonly dom: HTMLElement;
  private readonly still: HTMLImageElement;
  private readonly body: HTMLElement;
  private path: string | null = null;
  private stop: (() => void) | null = null;

  constructor(
    private readonly ctx: Ctx,
    private readonly how: AnimationMount = {},
  ) {
    this.dom = el("div", "kasten-animation-live");
    this.still = el("img", "kasten-animation-still", { draggable: false });
    this.still.addEventListener("load", () => {
      if (this.still.naturalWidth > 0) this.dom.style.setProperty("--animation-width", `${this.still.naturalWidth}px`);
    });
    this.body = el("div", "kasten-animation-body");
    this.dom.append(this.still, this.body);
  }

  /** The width of the picture as it is, before `ratio`: its own, or the page's where that is less. */
  get fullWidth(): number {
    const room = this.dom.parentElement?.getBoundingClientRect().width ?? 0;
    return Math.min(this.still.naturalWidth || USUAL_WIDTH, room || USUAL_WIDTH);
  }

  /** Shows the animation at `path`, with the picture at `url` until it lives. */
  show(path: string, url: string, alt: string, ratio: number): void {
    this.still.alt = alt;
    this.dom.style.setProperty("--animation-ratio", String(ratio));
    if (this.still.getAttribute("src") !== url) this.still.src = url;
    if (path === this.path) return;
    this.unmount();
    this.path = path;
    const stopWaiting = whenNear(this.dom, () => {
      const unmount = linksOf(this.ctx).mountAnimation?.(freshHost(this.body), path, this.how);
      // The page may be going away inside React's own update: let it finish.
      this.stop = () => unmount && queueMicrotask(unmount);
    });
    // It may be near already, and is let go of in another way then.
    this.stop ??= stopWaiting;
  }

  /** Whether an event belongs to the living part, so the page around it leaves it alone. */
  owns(target: EventTarget | null): boolean {
    return target instanceof Node && this.body.contains(target);
  }

  /** Moves the focus into it; false while there is nothing to focus yet. */
  focus(): boolean {
    const inside = this.body.querySelector<HTMLElement>(".ka");
    inside?.focus();
    return Boolean(inside);
  }

  unmount(): void {
    this.stop?.();
    this.stop = null;
    this.path = null;
  }
}
