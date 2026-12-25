import { type JSX, type KeyboardEvent, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";

import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { useUiValue } from "../chrome/useUiValue.ts";
import { leaveCopy, pass, slowMs } from "../motion.ts";
import { Icon } from "../ui/Icon.tsx";
import { useEditorValue } from "../useEditor.ts";
import { MAX_HEIGHT, MIN_HEIGHT, clampHeight, readHeight, saveHeight } from "./height.ts";
import { NotesEditor } from "./NotesEditor.tsx";
import "./notes.css";

/** How high the bar is that is left of the notes when they are folded. */
const BAR = 27;

export { WRITE_DELAY } from "./NotesEditor.tsx";

/**
 * The speaker notes under the slide, with a strip above them that folds them away (and a bar to bring them back): the slide gets the
 * room while the notes are not wanted, and the person need not go to a menu to change that.
 */
export function NotesPane({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  const open = useUiValue(ui, (state) => state.notesOpen && !state.room.foldNotes);
  const slideId = useEditorValue(session, (state) => state.slideId);
  const [height, setHeight] = useState(readHeight);
  const [resizing, setResizing] = useState(false);
  const latest = useRef(height);
  latest.current = height;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  // They come up from their bar and go back down to it: folded, a copy goes down while the slide has the room already.
  const folded = useRef(!open);
  if (!open) folded.current = true;
  const pane = useCallback((node: HTMLElement | null) => {
    if (!node) return;
    const down = () => `0 ${Math.max(0, node.offsetHeight - BAR)}px`;
    if (folded.current) pass(node, true, down());
    folded.current = false;
    return () => leaveCopy(node, node.parentElement, { to: down(), ms: slowMs(node) });
  }, []);

  const change = (next: number) => {
    setHeight(clampHeight(next));
    saveHeight(next);
  };

  // Drag the top edge: up makes the pane taller.
  const grab = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const from = { y: event.clientY, height: latest.current };
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // The window's own events do as well.
    }
    const move = (pointer: globalThis.PointerEvent) => setHeight(clampHeight(from.height + from.y - pointer.clientY));
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      stop.current = null;
      setResizing(false);
      saveHeight(latest.current);
    };
    stop.current = end;
    setResizing(true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const onGripKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16;
    const next = event.key === "ArrowUp" ? latest.current + step : event.key === "ArrowDown" ? latest.current - step : event.key === "Home" ? MIN_HEIGHT : event.key === "End" ? MAX_HEIGHT : null;
    if (next === null) return;
    event.preventDefault();
    change(next);
  };

  if (!open) {
    return (
      <button type="button" className="ks-btn ks-notes-bar" aria-label="Show speaker notes" data-tip="Show speaker notes" onClick={() => ui.toggleNotes()}>
        <Icon name="chevron-up" size={14} />
        <span>Speaker notes</span>
      </button>
    );
  }

  return (
    <section ref={pane} className="ks-notes" aria-label="Speaker notes" style={{ height }}>
      <button type="button" className="ks-btn ks-notes-head" aria-label="Hide speaker notes" data-tip="Hide speaker notes" onClick={() => ui.toggleNotes()}>
        <Icon name="chevron-down" size={14} />
        <span>Speaker notes</span>
      </button>
      <div
        className={`ks-notes-grip${resizing ? " is-active" : ""}`}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize speaker notes"
        aria-valuemin={MIN_HEIGHT}
        aria-valuemax={MAX_HEIGHT}
        aria-valuenow={height}
        tabIndex={0}
        onPointerDown={grab}
        onKeyDown={onGripKey}
      />
      {/* One editor for each slide, so the words of one slide are never shown, or written, for another. */}
      <NotesEditor key={slideId} session={session} slideId={slideId} />
    </section>
  );
}

