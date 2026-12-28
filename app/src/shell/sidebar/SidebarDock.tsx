// Where the sidebar stands: beside the page, or slid out of sight to its
// left. The page takes its new width once, at the start, and the sidebar
// slides over the freed or taken room; it stays drawn while it is hidden, so
// that nothing is made anew while it moves. Hidden, it comes out over the
// page when the pointer rests at the window's left edge, and goes back once
// the pointer has left it.

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";

import { boxOf } from "../../features/browser/bounds";
import { holdWhile, useOccludes } from "../../features/browser/occlusion";
import { SIDEBAR_WIDTH, usePrefs } from "../../features/workspace/prefs";
import { useWorkspace } from "../../features/workspace/store";
import { modalOpen, typingIn } from "../../lib/keys";
import { useShell } from "../../lib/store";
import { byKeyboard } from "../../ui/last-input";
import { focusIsLost } from "../../ui/place";
import { ResizeHandle } from "../../ui/ResizeHandle";
import { goToPage, goToSidebar } from "../parts";
import { Sidebar } from "../Sidebar";
import { putSidebarAway, useSidebarAsked } from "./shown";

/** The pointer rests at the edge this long before the sidebar comes out, so that one that only passes does not bring it. */
const REST_MS = 120;
/** It goes back this long after the pointer left it, for one that slipped off. */
const LEAVE_MS = 250;

/** Whether something keeps it out although the pointer is elsewhere: a menu opened from it, a name being typed, a drag, a question. */
const isHeld = (el: HTMLElement): boolean =>
  el.querySelector('[aria-expanded="true"][aria-haspopup]') !== null || (el.contains(document.activeElement) && typingIn(document.activeElement)) || el.querySelector("[data-dragging]") !== null || modalOpen();

function useOverPage(open: boolean, edge: boolean) {
  const [over, setOver] = useState(false);
  const slide = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const wait = useCallback((run: () => void, ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(run, ms);
  }, []);
  const stay = useCallback(() => clearTimeout(timer.current), []);
  const leave = useCallback(() => {
    const look = () => {
      if (slide.current && isHeld(slide.current)) wait(look, LEAVE_MS);
      else setOver(false);
    };
    wait(look, LEAVE_MS);
  }, [wait]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // Shown for good, or no longer to be had here: it is not over the page.
  useEffect(() => {
    if (open || !edge) setOver(false);
  }, [open, edge]);
  useEffect(() => {
    if (!over) return;
    // Last of all: Escape first lets go of a menu, a name, what is picked.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setOver(false);
    };
    window.addEventListener("keydown", onKey);
    // Out of the window at its left, the pointer leaves nothing on the page.
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, [over, leave]);
  return { over, slide, come: () => wait(() => setOver(true), REST_MS), stay, leave };
}

/** The sidebar's button: the one in it, or the one in the row of tabs. */
const BUTTON = '[aria-controls="sidebar"]';

/** The keyboard does not go out of sight with the sidebar: it goes on in the page, and comes back with the sidebar, unless the person has gone on in the page since.
 * From the sidebar's button it goes to the button that stands there then, so that a second press undoes the first. */
function useKeysAlong(slide: RefObject<HTMLElement | null>, open: boolean, shown: boolean): void {
  /** What got the focus when the sidebar went, while nothing was done with it. */
  const lent = useRef<Element | null>(null);
  const was = useRef(shown);
  /** The keys were in the sidebar last: a browser may take them out of what is hidden before it is asked where they are. */
  const inside = useRef(false);
  const onButton = useRef(false);
  useEffect(() => {
    const onFocus = (event: FocusEvent) => {
      const at = event.target instanceof Element ? event.target : null;
      inside.current = at !== null && slide.current?.contains(at) === true;
      onButton.current = at?.matches(BUTTON) === true;
    };
    document.addEventListener("focusin", onFocus);
    return () => document.removeEventListener("focusin", onFocus);
  }, [slide]);
  useEffect(() => {
    const keep = () => void (lent.current = null);
    const kinds = ["pointerdown", "beforeinput"] as const;
    for (const kind of kinds) window.addEventListener(kind, keep, true);
    return () => {
      for (const kind of kinds) window.removeEventListener(kind, keep, true);
    };
  }, []);
  useLayoutEffect(() => {
    if (was.current === shown) return;
    was.current = shown;
    const now = document.activeElement;
    if (!shown) {
      if (!slide.current?.contains(now) && !(focusIsLost() && byKeyboard())) return;
      const own = slide.current?.contains(now) || inside.current;
      const button = onButton.current && byKeyboard() ? document.querySelector<HTMLElement>(`.kasten-pane ${BUTTON}`) : null;
      if (button) return button.focus();
      goToPage();
      // Lost with something else that went (the panel, the row over the page, in focus mode), they stay in the page afterwards.
      lent.current = own ? document.activeElement : null;
    } else if (open && byKeyboard() && (focusIsLost() || now === lent.current)) {
      if (onButton.current) slide.current?.querySelector<HTMLElement>(BUTTON)?.focus();
      else goToSidebar();
    }
  }, [slide, open, shown]);
}

/** In a narrow window it was asked for with a key or the button: it goes with Escape, a press beside it, or as another place opens. */
function useAskedFor(slide: RefObject<HTMLElement | null>): boolean {
  const asked = useSidebarAsked();
  useEffect(() => {
    if (!asked) return;
    const beside = (event: PointerEvent) => {
      const at = event.target as Element;
      if (!slide.current?.contains(at) && !at.closest('[role="menu"], [role="dialog"], [aria-controls="sidebar"]')) putSidebarAway();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      putSidebarAway();
    };
    const stop = useWorkspace.subscribe((now, before) => {
      if (now.layout !== before.layout) putSidebarAway();
    });
    window.addEventListener("pointerdown", beside);
    window.addEventListener("keydown", onKey);
    return () => {
      stop();
      window.removeEventListener("pointerdown", beside);
      window.removeEventListener("keydown", onKey);
    };
  }, [asked, slide]);
  return asked;
}

/** `edge`: whether the hidden sidebar comes out at the window's edge (not in focus mode, which leaves only the page). */
export function SidebarDock({ open, edge }: { open: boolean; edge: boolean }) {
  const width = usePrefs((s) => s.sidebarWidth);
  const dock = useRef<HTMLDivElement>(null);
  const { over: rested, slide, come, stay, leave } = useOverPage(open, edge);
  const asked = useAskedFor(slide);
  const over = rested || asked;
  const shown = open || over;
  useKeysAlong(slide, open || asked, shown);
  // A browser tab's page, which is drawn over everything, steps aside for it.
  useOccludes(over, () => (slide.current ? boxOf(slide.current.getBoundingClientRect()) : null));
  // A new project's name is typed in it.
  const naming = useShell((s) => s.namingProject);

  return (
    <div ref={dock} className="side-dock" data-state={open ? "open" : over ? "over" : "hidden"} style={{ "--side-w": `${width}px` } as CSSProperties}>
      {!open && edge && <div className="side-edge" aria-hidden="true" onPointerEnter={come} onPointerLeave={stay} onDragEnter={come} onDragLeave={stay} />}
      <div
        ref={slide}
        className="side-slide"
        inert={!shown}
        aria-hidden={!shown || undefined}
        onPointerEnter={stay}
        onPointerLeave={over && !naming ? leave : undefined}
        onDragEnter={stay}
        onDrop={over ? leave : undefined}
        // A browser tab's own page would swallow the pointer as the edge is dragged across it.
        onPointerDownCapture={(event) => (event.target as Element).closest(".kasten-resize") && holdWhile("sidebar-width")}
      >
        <Sidebar />
        <ResizeHandle
          label="Resize the sidebar"
          edge="right"
          width={width}
          {...SIDEBAR_WIDTH}
          // Straight to the page: nothing is drawn again while the edge is dragged.
          onChange={(w) => dock.current?.style.setProperty("--side-w", `${w}px`)}
          onCommit={(sidebarWidth) => usePrefs.getState().set({ sidebarWidth })}
        />
      </div>
    </div>
  );
}
