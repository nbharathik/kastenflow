import { type JSX, useEffect, useRef } from "react";

import { swallowKeys } from "../menus/focus.ts";
import { keepsEditorFocus } from "../menus/useDropdown.ts";
import { addSlide } from "../new-slide.ts";
import type { EditorSession } from "../session/session.ts";
import { useImageUrl } from "../filmstrip/SlideThumb.tsx";
import type { EditorUi, NewSlides } from "../ui-state.ts";
import { Popover, type Anchor } from "../ui/Popover.tsx";
import { useEditor } from "../useEditor.ts";
import { useUiState } from "../useUi.ts";
import { markedDefault } from "./default-layout.ts";
import { LayoutPicker } from "./LayoutPicker.tsx";
import { copyLibraryLayout } from "./library-ops.ts";
import { useLibrary } from "./library-state.ts";
import { LibraryPicker } from "./LibraryPicker.tsx";
import "./layouts.css";

interface NewSlideMenuProps {
  session: EditorSession;
  ui: EditorUi;
  anchor: Anchor;
  /** The keyboard opened it (so the editor's text box is not holding the focus). */
  keyboard: boolean;
  onClose(): void;
}

/** What New slide can start from, and what each choice says. */
const STARTS: { value: NewSlides; label: string; title: string }[] = [
  { value: "blank", label: "Blank", title: "A new slide starts blank" },
  { value: "same", label: "Same as current", title: "A new slide starts on the layout of the slide shown" },
  { value: "mine", label: "My default", title: "A new slide starts on the layout you made the default" },
];

/**
 * What the arrow beside New slide opens: every layout of the deck as a live thumbnail (the ones you made beside the built-in ones),
 * what the New slide button itself makes, and the ways to make a layout of your own.
 */
export function NewSlideMenu({ session, ui, anchor, keyboard, onClose }: NewSlideMenuProps): JSX.Element {
  const { deck } = useEditor(session);
  const { newSlides } = useUiState(ui);
  const imageUrl = useImageUrl(session);
  const marked = markedDefault(deck);
  const library = useLibrary(session);
  // The layouts have the arrows and Enter as soon as it is open, unless a text box that is being written in keeps the keys.
  const keepFocus = keepsEditorFocus(ui, keyboard);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!keepFocus) heading.current?.parentElement?.querySelector<HTMLElement>('[role="option"][tabindex="0"]')?.focus({ preventScroll: true });
  }, []);
  const open = (dialog: "layout-save" | "layouts-manage" | "reuse-slides") => {
    onClose();
    // An app that can search the slides of all its decks has its own window for it.
    if (dialog === "reuse-slides" && session.host.insertSlides) session.host.insertSlides(session.state.slideId);
    else ui.openDialog(dialog);
  };
  return (
    // Its keys are its own: Delete here is not for the slides beside it.
    <div style={{ display: "contents" }} onKeyDown={swallowKeys}>
      <Popover anchor={anchor} onClose={onClose} className="ks-lp-pop" label="New slide layouts" keepFocus={keepFocus}>
        <h3 ref={heading} className="ks-lp-heading">New slide with layout</h3>
        <LayoutPicker
          deck={deck}
          imageUrl={imageUrl}
          columns={3}
          onPick={(name) => {
            onClose();
            addSlide(session, ui, { layout: name });
          }}
        />
        <LibraryPicker
          deck={deck}
          imageUrl={imageUrl}
          view={library}
          columns={3}
          onPick={(item) => {
            onClose();
            // The deck gets its own copy of the layout, so it still opens without the library.
            const layout = copyLibraryLayout(session, item.layout);
            if (layout) addSlide(session, ui, { layout });
          }}
        />
        <div className="ks-lp-foot">
          <div className="ks-lp-starts" role="radiogroup" aria-label="New slides start">
            <span className="ks-lp-starts-label">New slides start</span>
            {STARTS.map((choice) => (
              <button
                key={choice.value}
                type="button"
                role="radio"
                aria-checked={newSlides === choice.value}
                title={choice.title}
                className={`ks-btn ks-lp-start${newSlides === choice.value ? " is-on" : ""}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => ui.setNewSlides(choice.value)}
              >
                {choice.label}
              </button>
            ))}
          </div>
          {newSlides === "mine" ? <p className="ks-lp-note">{marked ? `My default is “${deck.theme.layouts.find((layout) => layout.name === marked)?.label ?? marked}”.` : "No layout is marked as the default yet, so new slides start blank. Mark one in Manage layouts."}</p> : null}
          <div className="ks-lp-links">
            {session.host.decks || session.host.insertSlides ? (
              <button type="button" className="ks-btn ks-lp-link" onMouseDown={(event) => event.preventDefault()} onClick={() => open("reuse-slides")}>
                Slides from another deck…
              </button>
            ) : null}
            <button type="button" className="ks-btn ks-lp-link" onMouseDown={(event) => event.preventDefault()} onClick={() => open("layout-save")}>
              Save slide as layout…
            </button>
            <button type="button" className="ks-btn ks-lp-link" onMouseDown={(event) => event.preventDefault()} onClick={() => open("layouts-manage")}>
              Manage layouts…
            </button>
          </div>
        </div>
      </Popover>
    </div>
  );
}
