// One of the example's decks was left in the middle, as somebody's deck would
// be: its editor opens on that slide, until the deck is left somewhere else.
// What is kept belongs to the vault that is open (vault-window.ts), so this
// waits for the window to have opened it.

import { deckUi, keepDeckUi, leftAt } from "../../slides/deck-ui";
import { useWorkspace } from "../store";
import { LEFT_AT } from "./sample-decks";

const leave = () => {
  if (leftAt(LEFT_AT.path) || deckUi(LEFT_AT.path)) return;
  const slide = LEFT_AT.slide;
  keepDeckUi(LEFT_AT.path, { panel: null, dock: null, view: "edit", slideId: slide, slideSelection: [slide], selection: [], filmstripOpen: true, filmstripWidth: null, filmstripScroll: 0 }, LEFT_AT.at);
};

export function leaveSampleDeck(): void {
  if (useWorkspace.getState().ready) return leave();
  const stop = useWorkspace.subscribe(({ ready }) => {
    if (!ready) return;
    stop();
    leave();
  });
}
