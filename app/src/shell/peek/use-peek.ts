// What both peeks do besides showing a page: name it once its own title has
// scrolled away, and have the next and the previous one of the list ready.

import { useCallback, useEffect, useState, type UIEvent } from "react";

import { besideAt } from "../../features/peek/order";
import { warmPage } from "../../features/peek/warm";
import { openKind } from "../../features/workspace/open-kind";

/** The title of a page ends about this far down. */
const TITLE_END = 72;

/** Whether the bar names the page: a whiteboard or a PDF always, a page while its own title is out of sight. */
export function usePeekTitle(path: string): { away: boolean; onScroll: (event: UIEvent<HTMLElement>) => void } {
  const [scrolled, setScrolled] = useState<string | null>(null);
  const onScroll = useCallback(
    (event: UIEvent<HTMLElement>) => {
      const box = event.target as HTMLElement;
      if (box.classList?.contains("kasten-page-main")) setScrolled(box.scrollTop > TITLE_END ? path : null);
    },
    [path],
  );
  return { away: openKind(path) !== "page" || scrolled === path, onScroll };
}

/** The page has to be there first; then its neighbours are read. */
const AFTER_MS = 150;

export function useNeighboursReady(path: string): void {
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const step of [1, -1]) {
        const next = besideAt(step);
        // Reading ahead only: opening the page says what is wrong with it.
        if (next) void warmPage(next)?.catch(() => {});
      }
    }, AFTER_MS);
    return () => clearTimeout(timer);
  }, [path]);
}
