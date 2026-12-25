// Focus mode: only the page. The sidebar, the tabs, the row under them, the
// panel, the status bar and what stands beside the panes all go; the same
// key or Escape brings them back. The text stays where it was: the page keeps
// the place and the width its pane had, and, when it was scrolled, its lines
// keep their height too. What fills its pane (a full-width page, a board, a
// graph) fills the window.

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { useKeyLabel, withKey } from "../features/shortcuts/store";
import { motionKind, slide } from "../lib/flip";
import { useShell } from "../lib/store";

/** What scrolls the page in a pane. */
const scrollerOf = (pane: HTMLElement) => pane.querySelector<HTMLElement>("[data-scroll-root]:not([style*='display: none']) > .kasten-page > .kasten-page-main") ?? pane.querySelector<HTMLElement>("[data-scroll-root]:not([style*='display: none'])");

/** Whether the pane shows text in a column, whose place is worth keeping. */
const hasColumn = (pane: HTMLElement) => pane.querySelector("[data-scroll-root]:not([style*='display: none']) :is(.kasten-page:not(.is-full-width), .kasten-journal)") !== null;

interface Held {
  left: number;
  right: number;
  /** Where the scroller began, and how far it was scrolled. */
  top: number;
  scrolled: number;
}

/** Null for a pane that is hidden: it has no place to keep. */
function held(pane: HTMLElement): Held | null {
  if (pane.style.display === "none") return null;
  const { left, right } = pane.getBoundingClientRect();
  const scroller = scrollerOf(pane);
  return { left, right, top: scroller?.getBoundingClientRect().top ?? 0, scrolled: scroller?.scrollTop ?? 0 };
}

/** At its top the page takes the room of the bars that go, or gives it back: it glides there. Down from under the bars it is what is in the
 * scroller that moves, so that nothing is seen over them. */
function comeUpOrDown(scroller: HTMLElement, from: number): void {
  if (Math.abs(from) < 1) return;
  for (const el of from > 0 ? [scroller] : ([...scroller.children] as HTMLElement[]).slice(0, 40)) slide(el, [{ translate: `0 ${from}px` }, { translate: "0 0" }], "slide");
}

/** Keeps the text of `pane` where it is as focus mode comes and goes (`bare`). */
export function useHeldPlace(pane: RefObject<HTMLElement | null>, bare: boolean): void {
  const last = useRef<{ bare: boolean; before: Held | null }>({ bare, before: null });
  // While drawing, the window still shows the pane as it was.
  if (last.current.bare !== bare) last.current = { bare, before: pane.current && held(pane.current) };
  useLayoutEffect(() => {
    const el = pane.current;
    const { before } = last.current;
    last.current.before = null;
    if (!el) return;
    const free = () => {
      el.style.removeProperty("--held-left");
      el.style.removeProperty("--held-right");
      delete el.dataset.held;
    };
    if (before) {
      if (bare && hasColumn(el)) {
        const now = el.getBoundingClientRect();
        // What scrolls the text keeps them free, so that a cover still goes from edge to edge (tabs.css, with the panel's room).
        el.style.setProperty("--held-left", `${Math.max(0, before.left - now.left)}px`);
        el.style.setProperty("--held-right", `${Math.max(0, now.right - before.right)}px`);
        el.dataset.held = "";
      }
      const scroller = scrollerOf(el);
      if (scroller && before.scrolled > 0) scroller.scrollTop = before.scrolled + scroller.getBoundingClientRect().top - before.top;
      else if (scroller && motionKind() === "slide") comeUpOrDown(scroller, before.top - scroller.getBoundingClientRect().top);
    }
    if (!bare) return;
    // Another size of window is another place: the text takes the middle of it.
    window.addEventListener("resize", free);
    return () => {
      window.removeEventListener("resize", free);
      free();
    };
  }, [pane, bare]);
}

/** How long the way out shows as focus mode begins, and after the pointer was at the top of the window. */
const SHOWN_MS = 2200;
const TOP_EDGE = 12;

/** The way out with the pointer: for a moment as it begins, and whenever the pointer goes to the top of the window. */
export function LeaveFocus() {
  const key = useKeyLabel("focus");
  const [shown, setShown] = useState(true);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(false), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [shown]);
  useEffect(() => {
    const onMove = (event: PointerEvent) => event.clientY < TOP_EDGE && setShown(true);
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);
  return (
    <button type="button" className="kasten-leave-focus" data-shown={shown || undefined} onClick={useShell.getState().toggleFocus}>
      {withKey("Exit focus mode", key)}
    </button>
  );
}
