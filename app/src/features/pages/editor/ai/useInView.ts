// Keeps the AI panel where it can be read and pressed: it comes into view as
// it opens and while its answer grows, and is never taller than the pane, so
// the buttons at its foot are always there. Once the person scrolls, the page
// stays where they put it.

import { useEffect, type RefObject } from "react";

/** What scrolls the page: the nearest element round `el` that does. */
function scrollerOf(el: HTMLElement): HTMLElement {
  for (let node = el.parentElement; node; node = node.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(node).overflowY)) return node;
  }
  return document.documentElement;
}

export function useInView(card: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = card.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const scroller = scrollerOf(el);
    let theirs = false;
    // A scroll in the answer itself is not one of the page.
    const scrolled = (event: Event) => {
      if (!el.contains(event.target as Node)) theirs = true;
    };
    const fit = () => {
      el.style.setProperty("--kasten-ai-room", `${scroller.clientHeight}px`);
      if (!theirs) el.scrollIntoView({ block: "nearest" });
    };
    const sizes = new ResizeObserver(fit);
    sizes.observe(el);
    sizes.observe(scroller);
    scroller.addEventListener("wheel", scrolled, { passive: true });
    scroller.addEventListener("touchmove", scrolled, { passive: true });
    return () => {
      sizes.disconnect();
      scroller.removeEventListener("wheel", scrolled);
      scroller.removeEventListener("touchmove", scrolled);
    };
  }, [card]);
}
