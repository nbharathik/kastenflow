// Opening a deck at one of its slides, from a list of slides or from Ctrl+K.

import { type OpenHow, useWorkspace } from "../../workspace/store";
import { deckUi, keepDeckUi } from "../deck-ui";
import { focusDeck } from "../return-to-slides";
import { openDeck } from "./open-decks";

/** Opens the deck at `path` on `slide`: its open tab comes forward, unless a click with Ctrl, Shift or Alt asks for another place. */
export function openSlide(path: string, slide: string, how: OpenHow = "here"): void {
  // An editor that is not there yet opens as it was left, on this slide.
  const left = deckUi(path);
  keepDeckUi(path, { panel: null, selection: [], filmstripOpen: true, filmstripWidth: null, filmstripScroll: 0, ...left, view: "edit", slideId: slide, slideSelection: [slide], ...(left ? { selection: [] } : {}) });
  const session = openDeck(path);
  if (!(how === "here" && focusDeck(path))) useWorkspace.getState().openPath(path, how);
  session?.selectSlides([slide]);
}
