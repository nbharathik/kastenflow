// Which of the page's headings the reader is under. Positions are read once in
// a frame while the page scrolls and nothing is written there, so the scroll
// itself waits for nothing.

import { useCallback, useEffect, useRef, useState } from "react";

import { drawnEntries, type Entry, type Root } from "./page-read";

/** A heading counts from this far below the top of the page: its words are read then, not those above it. */
const LINE = 96;
/** A move to a heading that ends without a sound (it was there already) is over after this long. */
const MOVE_MS = 1000;

/** The entry the page is at (-1 above the first), and how to say that the page is on its way to one. */
export function useHeadingInView(root: Root, entries: readonly Entry[]): [current: number, going: (to: number) => void] {
  const [current, setCurrent] = useState(-1);
  /** The heading just gone to stays marked until the reader scrolls on, though a short last section never reaches the top. */
  const held = useRef<{ over: boolean } | null>(null);

  useEffect(() => {
    const scroller = root.current?.closest<HTMLElement>(".kasten-page-main");
    if (!scroller) return;
    let drawn: (HTMLElement | null)[] | null = null;
    let frame = 0;
    const read = () => {
      frame = 0;
      if (held.current) return;
      drawn = drawn?.every((el) => !el || el.isConnected) ? drawn : drawnEntries(entries, root.current);
      const line = scroller.getBoundingClientRect().top + LINE;
      const atEnd = scroller.scrollTop > 0 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
      let at = -1;
      for (let i = 0; i < drawn.length; i++) {
        const box = drawn[i]?.getBoundingClientRect();
        if (!box?.height) continue;
        if (box.top > (atEnd ? line + scroller.clientHeight : line)) break;
        at = i;
      }
      setCurrent(at);
    };
    const onScroll = () => {
      if (held.current?.over) held.current = null;
      if (!held.current) frame ||= requestAnimationFrame(read);
    };
    const onEnd = () => {
      if (held.current) held.current.over = true;
    };
    frame = requestAnimationFrame(read);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    scroller.addEventListener("scrollend", onEnd);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", onScroll);
      scroller.removeEventListener("scrollend", onEnd);
    };
  }, [root, entries]);

  const going = useCallback((to: number) => {
    const move = { over: false };
    held.current = move;
    setTimeout(() => (move.over = true), MOVE_MS);
    setCurrent(to);
  }, []);
  return [current, going];
}
