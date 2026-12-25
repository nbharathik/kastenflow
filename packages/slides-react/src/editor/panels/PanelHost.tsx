import { type JSX, type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

import { PANEL_WIDTH, chromeOf, useChromeValue } from "../chrome/chrome.ts";
import { useUiValue } from "../chrome/useUiValue.ts";
import { useFocusBack, useFocusToHead } from "../focus/give-back.ts";
import { EASE, moveMs, play } from "../motion.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi, UiState } from "../ui-state.ts";
import { SidePanel } from "./SidePanel.tsx";

/** What stands in the one place at the right: a panel, or the column that takes turns with it (`RightDock`). */
const sideOpen = (state: UiState): boolean => state.panel !== null || state.dock !== null;
const sideShown = (state: UiState): string | null => state.panel ?? (state.dock && `dock-${state.dock}`);
const SIDE = ".ks-side-panel, .ks-panel-host, .ks-dock";

/** How far an arrow key moves the panel's edge, and Shift. */
const KEY_STEP = 16;
const KEY_STEP_BIG = 64;

/**
 * Where the side panel lives: beside the slide, as wide as the person made it (the edge is a handle: drag it, use the arrow keys, double
 * click for the usual width) and kept in this browser. It comes in from the right edge, and is gone at once when it is closed. The assistant
 * and the deck notes stand in the same place, one at a time; closing whichever is open gives the focus back to what had it before.
 */
export function PanelHost({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element | null {
  const open = useUiValue(ui, (state) => state.panel !== null);
  useFocusBack(ui, sideOpen, SIDE, "opener");
  useFocusToHead(ui, sideShown, SIDE, "[data-side-head]");
  // Drawn again with every change of what is there, so that the focus is seen to then.
  useUiValue(ui, sideShown);
  const width = useChromeValue(ui, (state) => state.panelWidth);
  const chrome = chromeOf(ui);
  const host = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const latest = useRef(width);
  latest.current = width;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  // It comes in as it is opened, not when its tab is shown again.
  const was = useRef(open);
  useLayoutEffect(() => {
    if (open && !was.current && host.current) play(host.current, [{ opacity: 0, transform: "translateX(8px)" }, {}], { duration: moveMs(host.current), easing: EASE });
    was.current = open;
  }, [open]);

  const grab = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const from = { x: event.clientX, width: latest.current };
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // The window's own events do as well.
    }
    // Dragging left makes the panel wider.
    const move = (pointer: globalThis.PointerEvent) => chrome.setPanelWidth(from.width + from.x - pointer.clientX, false);
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      stop.current = null;
      setDragging(false);
      chrome.setPanelWidth(latest.current);
    };
    stop.current = end;
    setDragging(true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const onEdgeKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? KEY_STEP_BIG : KEY_STEP;
    const next = event.key === "ArrowLeft" ? latest.current + step : event.key === "ArrowRight" ? latest.current - step : event.key === "Home" ? PANEL_WIDTH.max : event.key === "End" ? PANEL_WIDTH.min : null;
    if (next === null) return;
    event.preventDefault();
    chrome.setPanelWidth(next);
  };

  if (!open) return null;
  return (
    <div ref={host} className={`ks-panel-host${dragging ? " is-dragging" : ""}`} style={{ width }}>
      <div
        className={`ks-panel-edge${dragging ? " is-active" : ""}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the side panel"
        aria-valuemin={PANEL_WIDTH.min}
        aria-valuemax={PANEL_WIDTH.max}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={grab}
        onKeyDown={onEdgeKey}
        onDoubleClick={() => chrome.setPanelWidth(PANEL_WIDTH.start)}
      />
      <SidePanel session={session} ui={ui} />
    </div>
  );
}
