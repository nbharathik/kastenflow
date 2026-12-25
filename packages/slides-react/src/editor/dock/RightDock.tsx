import { type JSX, type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

import { DOCK_WIDTH, chromeOf, useChromeValue } from "../chrome/chrome.ts";
import { ReviewLine } from "../design-review/ReviewLine.tsx";
import { AiPanel } from "../panels/ai/AiPanel.tsx";
import { EASE, moveMs, play } from "../motion.ts";
import type { EditorSession } from "../session/session.ts";
import type { DockName, EditorUi } from "../ui-state.ts";
import { IconButton } from "../ui/Button.tsx";
import { Icon, type IconName } from "../ui/Icon.tsx";
import { useEditorValue } from "../useEditor.ts";
import { useUiValue } from "../chrome/useUiValue.ts";
import "./dock.css";

const KEY_STEP = 16;
const KEY_STEP_BIG = 64;

const TABS: { name: DockName; label: string; icon: IconName }[] = [
  { name: "ai", label: "Assistant", icon: "sparkles" },
  { name: "notes", label: "Deck notes", icon: "notebook-pen" },
];

/** The tabs the column offers: the deck notes only where the host keeps them. */
export function dockTabs(session: EditorSession): typeof TABS {
  return session.host.notesPanel ? TABS : TABS.filter((tab) => tab.name !== "notes");
}

/**
 * The column for the assistant and the deck notes, which are read and written in and may be wider than a panel. It stands in the same place
 * as the side panel (format options, themes…), and the two take turns. Its left edge is a handle: drag it, use the arrow keys, or double click for the usual width.
 */
export function RightDock({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element | null {
  const dock = useUiValue(ui, (state) => state.dock);
  const width = useChromeValue(ui, (state) => state.dockWidth);
  const deckTitle = useEditorValue(session, (state) => state.deck.title);
  const chrome = chromeOf(ui);
  const [dragging, setDragging] = useState(false);
  const latest = useRef(width);
  latest.current = width;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const aside = useRef<HTMLElement>(null);

  const Notes = session.host.notesPanel;
  // Notes asked for where the host keeps none: nothing to show.
  const shown = dock === "notes" && !Notes ? null : dock;

  // It comes in as the panel does.
  const was = useRef(shown);
  useLayoutEffect(() => {
    if (shown !== null && was.current === null && aside.current) play(aside.current, [{ opacity: 0, transform: "translateX(8px)" }, {}], { duration: moveMs(aside.current), easing: EASE });
    was.current = shown;
  }, [shown]);

  if (shown === null) return null;
  const tabs = dockTabs(session);

  const grab = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const from = { x: event.clientX, width: latest.current };
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // The window's own events do as well.
    }
    const move = (pointer: globalThis.PointerEvent) => chrome.setDockWidth(from.width + from.x - pointer.clientX, false);
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      stop.current = null;
      setDragging(false);
      chrome.setDockWidth(latest.current);
    };
    stop.current = end;
    setDragging(true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const onEdgeKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? KEY_STEP_BIG : KEY_STEP;
    const next = event.key === "ArrowLeft" ? latest.current + step : event.key === "ArrowRight" ? latest.current - step : event.key === "Home" ? DOCK_WIDTH.max : event.key === "End" ? DOCK_WIDTH.min : null;
    if (next === null) return;
    event.preventDefault();
    chrome.setDockWidth(next);
  };

  return (
    <aside
      ref={aside}
      className={`ks-dock${dragging ? " is-dragging" : ""}`}
      aria-label={shown === "ai" ? "Assistant" : "Deck notes"}
      style={{ width }}
      tabIndex={-1}
      // Delete and Backspace typed here are the words', never the slide's.
      onKeyDown={(event) => {
        if (event.key === "Delete" || event.key === "Backspace") event.stopPropagation();
      }}
    >
      <div
        className={`ks-dock-edge${dragging ? " is-active" : ""}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize the column"
        aria-valuemin={DOCK_WIDTH.min}
        aria-valuemax={DOCK_WIDTH.max}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={grab}
        onKeyDown={onEdgeKey}
        onDoubleClick={() => chrome.setDockWidth(DOCK_WIDTH.start)}
      />
      <div className="ks-dock-head" role="tablist" aria-label="Assistant and notes">
        {tabs.map((tab) => (
          <button
            key={tab.name}
            type="button"
            role="tab"
            data-dock={tab.name}
            data-side-head={shown === tab.name ? "" : undefined}
            className="ks-btn ks-dock-tab"
            aria-selected={shown === tab.name}
            onClick={() => ui.openDock(tab.name)}
          >
            <Icon name={tab.icon} size={15} />
            <span>{tab.label}</span>
          </button>
        ))}
        <span className="ks-dock-spacer" />
        <IconButton icon="x" label="Close" className="ks-dock-close" onClick={() => ui.openDock(null)} />
      </div>
      {shown === "ai" ? <ReviewLine session={session} ui={ui} /> : null}
      <div className="ks-dock-body" role="tabpanel">
        {shown === "ai" ? <AiPanel session={session} ui={ui} /> : null}
        {shown === "notes" && Notes ? (
          <div className="ks-dock-notes" data-ks-own-keys="">
            <Notes deckTitle={deckTitle} />
          </div>
        ) : null}
      </div>
    </aside>
  );
}
