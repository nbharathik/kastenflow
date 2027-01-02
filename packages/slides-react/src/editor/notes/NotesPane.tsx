import { type JSX, type KeyboardEvent, type PointerEvent, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";

import { notesShown } from "../chrome/room.ts";
import { useUiValue } from "../chrome/useUiValue.ts";
import { keysOf } from "../commands/index.ts";
import { useFocusBack } from "../focus/give-back.ts";
import { editorOf, focusHome } from "../focus/home.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { Icon } from "../ui/Icon.tsx";
import { useEditorValue } from "../useEditor.ts";
import { MAX_HEIGHT, MIN_HEIGHT, clampHeight, readHeight, saveHeight } from "./height.ts";
import { ReadNotes } from "./ReadNotes.tsx";
import { NotesEditor } from "./NotesEditor.tsx";
import { firstWords, timeToSay } from "./summary.ts";
import "./notes.css";

export { WRITE_DELAY } from "./NotesEditor.tsx";

const IN_NOTES = ".ks-notes";

/**
 * The speaker notes under the slide: one quiet line with their first words, which opens into the place they are written in. The slide has
 * the room while the notes are not being written, and what they say is still seen.
 */
export function NotesPane({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  const open = useUiValue(ui, notesShown);
  const slideId = useEditorValue(session, (state) => state.slideId);
  // Folded by a menu or a key while they were written in, the notes give the keys back to the slide.
  useFocusBack(ui, notesShown, IN_NOTES, "home");
  const pane = useRef<HTMLElement>(null);
  const size = useNotesHeight(pane);
  return open ? <OpenNotes session={session} ui={ui} slideId={slideId} pane={pane} size={size} /> : <FoldedNotes session={session} ui={ui} slideId={slideId} />;
}

interface Props {
  session: EditorSession;
  ui: EditorUi;
  slideId: string;
}

const useNotes = (session: EditorSession, slideId: string): string => useEditorValue(session, (state) => state.deck.slides.find((slide) => slide.id === slideId)?.notes ?? "");

/** The line that is left of the notes when they are folded. */
function FoldedNotes({ session, ui, slideId }: Props): JSX.Element {
  const words = firstWords(useNotes(session, slideId));
  return (
    <button type="button" className="ks-btn ks-notes-line" aria-expanded={false} title={keysOf("view.notes")} onClick={() => ui.toggleNotes()}>
      <Icon name="chevron-up" size={14} />
      {words === "" ? (
        <span>Add notes</span>
      ) : (
        <>
          <span>Notes:</span>
          <span className="ks-notes-quote">
            “<span className="ks-notes-first">{words}</span>”
          </span>
        </>
      )}
    </button>
  );
}

/** The notes, open: their line, now the way to fold them, over the box they are written in. */
function OpenNotes({ session, ui, slideId, pane, size }: Props & { pane: RefObject<HTMLElement | null>; size: ReturnType<typeof useNotesHeight> }): JSX.Element {
  const stored = useNotes(session, slideId);
  // What is in the box while it is typed, before the slide has it.
  const [typed, setTyped] = useState<{ slideId: string; words: string; over: string } | null>(null);
  const time = timeToSay(typed?.slideId === slideId && typed.over === stored ? typed.words : stored);

  // Opened by the person: they are about to write, after what is there.
  useLayoutEffect(() => {
    if (!ui.takeNotesCaret()) return;
    const box = pane.current?.querySelector<HTMLElement>(".ks-notes-text");
    if (!box) return;
    box.focus({ preventScroll: true });
    const end = document.createRange();
    end.selectNodeContents(box.lastElementChild ?? box);
    end.collapse(false);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(end);
    box.scrollTop = box.scrollHeight;
  }, [ui, pane]);

  // The slide has the keys before the box goes: leaving it writes what was typed.
  const fold = (from: HTMLElement) => {
    focusHome(editorOf(from));
    ui.toggleNotes();
  };

  return (
    <section ref={pane} className="ks-notes" aria-label="Speaker notes" style={{ height: size.height }}>
      <button type="button" className="ks-btn ks-notes-line" aria-expanded title="Fold the notes (Esc)" onClick={(event) => fold(event.currentTarget)}>
        <Icon name="chevron-down" size={14} />
        <span>Notes</span>
        {time ? <span className="ks-notes-time">{time}</span> : null}
      </button>
      <ReadNotes session={session} />
      <div
        className={`ks-notes-grip${size.resizing ? " is-active" : ""}`}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize speaker notes"
        aria-valuemin={MIN_HEIGHT}
        aria-valuemax={MAX_HEIGHT}
        aria-valuenow={size.height}
        tabIndex={0}
        onPointerDown={size.grab}
        onKeyDown={size.onKey}
      />
      {/* One editor for each slide, so the words of one slide are never shown, or written, for another. */}
      <NotesEditor key={slideId} session={session} slideId={slideId} onWords={(words) => setTyped({ slideId, words, over: stored })} onLeave={fold} />
    </section>
  );
}

/** How tall the open notes are, and the ways to change it: the top edge is dragged, or moved with the arrow keys. */
function useNotesHeight(pane: RefObject<HTMLElement | null>) {
  const [height, setHeight] = useState(readHeight);
  const [resizing, setResizing] = useState(false);
  const latest = useRef(height);
  latest.current = height;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const grab = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    // In a low window they are drawn lower than the height that is kept: the edge goes on from where it is seen.
    const from = { y: event.clientY, height: pane.current?.offsetHeight || latest.current };
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // The window's own events do as well.
    }
    // Up makes the pane taller.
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

  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 48 : 16;
    const next = event.key === "ArrowUp" ? latest.current + step : event.key === "ArrowDown" ? latest.current - step : event.key === "Home" ? MIN_HEIGHT : event.key === "End" ? MAX_HEIGHT : null;
    if (next === null) return;
    event.preventDefault();
    setHeight(clampHeight(next));
    saveHeight(next);
  };

  return { height, resizing, grab, onKey };
}
