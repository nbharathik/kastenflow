// When an editor takes the keys: as it opens, whenever its host says it is in use again, and as its tab is shown again after it was hidden. The
// first two give them to the text box that is open, else to the editor's home. The last gives them back to the place that had them: words meant for the speaker notes must
// not go to the slide, where a letter opens the selected text box.

import { type FocusEvent, type RefObject, useEffect, useLayoutEffect, useRef } from "react";

import type { EditorUi } from "../ui-state.ts";
import { canTakeFocus, focusHome } from "./home.ts";

/** Words that are written in the page itself, whose caret the browser forgets with the focus; that of a field it keeps. */
const WRITTEN_IN = "[contenteditable='true']";
/** A page with its own editor beside the slides (the deck notes): it is read again as it is shown, and puts its caret back itself. */
const OWN_KEYS = "[data-ks-own-keys]";
const TEXT_BOX = ".ks-text-layer";

interface Place {
  element: HTMLElement;
  caret: Range | null;
  ownKeys: boolean;
}

function placeOf(element: HTMLElement): Place {
  const selection = document.getSelection();
  const inside = element.matches(WRITTEN_IN) && selection !== null && selection.rangeCount > 0 && element.contains(selection.anchorNode);
  // A range follows its words when others change round it.
  return { element, caret: inside ? selection.getRangeAt(0).cloneRange() : null, ownKeys: element.closest(OWN_KEYS) !== null };
}

/** Gives the focus back to where it was, with its caret; to the editor's home when that place is gone. */
function goBack(place: Place | null, root: HTMLElement | null, ui: EditorUi): void {
  if (place && canTakeFocus(place.element)) {
    // An open text box has its caret in its own editor.
    if (ui.state.text && place.element.closest(TEXT_BOX)) ui.state.text.focus();
    else {
      place.element.focus({ preventScroll: true });
      if (place.caret) {
        const selection = document.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(place.caret);
      }
    }
    if (document.activeElement === place.element) return;
  }
  if (!place?.ownKeys) focusHome(root);
}

/** Gives the keys to the editor at `root` when `autoFocus` or `focusKey` asks for it. Answers what the root is to call when the focus comes and goes in it. */
export function useTakeKeys(root: RefObject<HTMLElement | null>, ui: EditorUi, autoFocus: boolean | undefined, focusKey: unknown): { onFocus(event: FocusEvent): void; onBlur(event: FocusEvent): void } {
  const last = useRef<Place | null>(null);
  const asked = useRef<{ autoFocus?: boolean | undefined; focusKey?: unknown }>({});
  /** The tab is hidden, or is just being shown: the focus that moves now is not the person's doing. */
  const away = useRef(false);

  const note = (target: EventTarget | null): void => {
    if (!away.current && target instanceof HTMLElement && root.current?.contains(target)) last.current = placeOf(target);
  };

  // Before the view goes out of sight: a place that is hidden has lost the focus, and its caret.
  useLayoutEffect(
    () => () => {
      note(document.activeElement);
      away.current = true;
    },
    [],
  );

  useEffect(() => {
    const back = away.current;
    const was = asked.current;
    away.current = false;
    asked.current = { autoFocus, focusKey };
    if (back) {
      if (autoFocus || focusKey) goBack(last.current, root.current, ui);
    } else if ((autoFocus && autoFocus !== was.autoFocus) || (focusKey && focusKey !== was.focusKey)) {
      // A text box left open beside another pane is written in further; on the slide, what is typed would go nowhere.
      if (ui.state.text) ui.state.text.focus();
      else focusHome(root.current);
    }
  }, [autoFocus, focusKey]);

  // As the focus leaves, the caret is still where it was.
  return { onFocus: (event) => note(event.target), onBlur: (event) => note(event.target) };
}
