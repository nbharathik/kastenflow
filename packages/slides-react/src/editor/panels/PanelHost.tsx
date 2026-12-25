import { type JSX, type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from "react";

import { PANEL_WIDTH, chromeOf, useChromeValue } from "../chrome/chrome.ts";
import { usePassage } from "../chrome/usePassage.ts";
import { useUiValue } from "../chrome/useUiValue.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { tooNarrowForBoth } from "../dock/RightDock.tsx";
import { SidePanel } from "./SidePanel.tsx";

/** How far an arrow key moves the panel's edge, and Shift. */
const KEY_STEP = 16;
const KEY_STEP_BIG = 64;

/**
 * Where the side panel lives: beside the slide, as wide as the person made it (the edge is a handle: drag it, use the arrow keys, double
 * click for the usual width) and kept in this browser. It comes in from the right edge and goes back to it; the slide beside it is laid out
 * once, for the room it will have, and glides there. Where motion is off it just appears.
 */
export function PanelHost({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element | null {
  const wanted = useUiValue(ui, (state) => state.panel);
  const width = useChromeValue(ui, (state) => state.panelWidth);
  const chrome = chromeOf(ui);
  const host = useRef<HTMLDivElement>(null);
  const { drawn: shown, going } = usePassage(host, wanted, "16px 0");
  const [dragging, setDragging] = useState(false);
  const latest = useRef(width);
  latest.current = width;
  const at = useRef(wanted);
  const stop = useRef<(() => void) | null>(null);

  useLayoutEffect(() => () => stop.current?.(), []);

  // Opened in a narrow editor: the column at the right (the assistant, the notes) makes way, so the slide keeps its room.
  useLayoutEffect(() => {
    const before = at.current;
    at.current = wanted;
    if (wanted !== null && before === null && ui.state.dock !== null && tooNarrowForBoth(host.current)) ui.openDock(null);
  }, [wanted, ui]);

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

  if (shown === null) return null;
  return (
    <div ref={host} className={`ks-panel-host${dragging ? " is-dragging" : ""}${going ? " is-going" : ""}`} inert={going} style={{ width }}>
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
      <SidePanel session={session} ui={ui} shown={shown} />
    </div>
  );
}
