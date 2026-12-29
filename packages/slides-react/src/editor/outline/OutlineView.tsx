import { type JSX, Fragment, useEffect, useLayoutEffect, useMemo, useRef } from "react";

import { useLeaveView } from "../filmstrip/leave-view.ts";
import type { EditorSession } from "../session/session.ts";
import { Icon } from "../ui/Icon.tsx";
import type { EditorUi } from "../ui-state.ts";
import { useEditorValue } from "../useEditor.ts";
import { showCombo } from "../commands/keys.ts";
import { useNews } from "../../use-kept.ts";
import { editorOf, focusIsLost } from "../focus/home.ts";
import { isSelectAllKey } from "../select-all/dom.ts";
import { type OutlineApi, OutlineRow } from "./OutlineRow.tsx";
import { pasteSlides } from "./pasted.ts";
import { hasSelectedWords, selectAllText, selectedWords } from "./select.ts";
import { createBody, textLayoutOf } from "./write.ts";
import "./outline.css";

/** Fields the focus is not taken from. */
const TYPED_IN = "input, textarea, select, [contenteditable='true']";

const titleField = (root: HTMLElement | null, slide: string) => root?.querySelector<HTMLElement>(`[data-slide="${slide}"] .ks-ol-title`);

/** A key that writes a character. */
const isTyping = (event: KeyboardEvent): boolean => event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing;

/** The deck as an outline of titles and bullets, edited as text. */
export function OutlineView({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  const deck = useEditorValue(session, (state) => state.deck);
  const shown = useEditorValue(session, (state) => state.slideId);
  const root = useRef<HTMLDivElement>(null);
  useLeaveView(root);
  // The field that gets the caret once it is on the page: the title of a slide added here, or the text one was given.
  const wanted = useRef<{ slide: string; field: "title" | "body" } | null>(null);

  const api = useMemo<OutlineApi>(() => {
    const show = (id: string) => {
      session.goTo(id);
      if (session.state.slideSelection.length !== 1) session.selectSlides([id]);
    };
    return {
      show,
      open(id) {
        show(id);
        ui.setView("edit");
      },
      addAfter(id) {
        // An outline is titles and points, so a slide made in it has a field for each.
        const layout = textLayoutOf(session.state.deck);
        const added = session.slides.add({ after: id, ...(layout ? { layout } : {}) });
        if (added) wanted.current = { slide: added, field: "title" };
      },
      pasteSlides(id, pasted) {
        const last = pasteSlides(session, id, pasted).at(-1);
        if (!last) return;
        wanted.current = { slide: last, field: "title" };
        show(last);
      },
      goOnFrom(id) {
        if (createBody(session, id)) {
          wanted.current = { slide: id, field: "body" };
          return;
        }
        const slides = session.state.deck.slides;
        const next = slides[slides.findIndex((slide) => slide.id === id) + 1];
        if (next) titleField(root.current, next.id)?.focus();
      },
    };
  }, [session, ui]);

  useEffect(() => {
    const found = wanted.current && root.current?.querySelector<HTMLElement>(`[data-slide="${wanted.current.slide}"] .ks-ol-${wanted.current.field}`);
    if (!found) return;
    wanted.current = null;
    found.focus();
  }, [deck.slides]);

  // Select all, from the key, the Edit menu or a right click, takes the words of every row.
  useEffect(() => ui.areas.register("outline", () => root.current && selectAllText(root.current)), [ui]);

  // Opening the outline shows the slide that was being edited.
  const opening = useNews();
  useLayoutEffect(() => {
    if (!opening()) return;
    root.current?.querySelector(`[data-slide="${shown}"]`)?.scrollIntoView?.({ block: "nearest" });
    // It is there to be written in: its caret is in the title of that slide, unless somebody is typing somewhere else.
    const now = document.activeElement;
    if (focusIsLost() || (editorOf(root.current)?.contains(now) && !now?.matches(TYPED_IN))) titleField(root.current, shown)?.focus({ preventScroll: true });
  }, []);

  const last = deck.slides[deck.slides.length - 1];
  return (
    <div
      ref={root}
      className="ks-outline-view"
      role="region"
      aria-label="Outline"
      // Holds the focus while words of several rows are selected, so that its keys reach it.
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && isTyping(event.nativeEvent)) {
          // The outline has the keys but no field has (the window came back, a menu closed): the letter goes in the title of the slide shown.
          titleField(root.current, session.state.slideId)?.focus();
        } else if (isSelectAllKey(event.nativeEvent)) {
          // The words of every row, not of the one field that has the focus.
          event.preventDefault();
          selectAllText(event.currentTarget);
        } else if (event.key === "Escape" && !event.nativeEvent.isComposing) {
          // Escape first drops the words selected across rows; failing that it leaves the field, so a press and a drag can begin anywhere.
          const field = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement ? event.target : null;
          if (hasSelectedWords()) {
            event.preventDefault();
            window.getSelection()?.removeAllRanges();
          } else if (field) {
            event.preventDefault();
            field.blur();
            event.currentTarget.focus({ preventScroll: true });
          } else {
            // Nothing left to let go of: back to the slide.
            event.preventDefault();
            ui.setView("edit");
          }
        }
      }}
      onCopy={(event) => {
        // Words selected across rows are copied as the lines they are; a selection inside one field is the browser's.
        if (!hasSelectedWords()) return;
        const words = selectedWords(event.currentTarget).join("\n");
        if (words === "") return;
        event.preventDefault();
        event.clipboardData.setData("text/plain", words);
      }}
    >
      <div className="ks-ol-page">
        {deck.slides.map((slide, index) => (
          <Fragment key={slide.id}>
            <OutlineRow session={session} api={api} slide={slide} index={index} shown={slide.id === shown} />
            <div className="ks-ol-gap">
              <button type="button" className="ks-btn ks-ol-plus" tabIndex={-1} aria-label={`Add a slide after slide ${index + 1}`} title="Add a slide here" onClick={() => api.addAfter(slide.id)} />
            </div>
          </Fragment>
        ))}
        <button type="button" className="ks-btn ks-ol-new" aria-keyshortcuts="Control+Enter" onClick={() => last && api.addAfter(last.id)}>
          <Icon name="plus" size={16} />
          <span>New slide</span>
          {/* The key that goes on to the next title, which nobody finds by trying. */}
          <kbd className="ks-kbd" aria-hidden="true">
            {showCombo("Mod+Enter")}
          </kbd>
        </button>
      </div>
    </div>
  );
}
