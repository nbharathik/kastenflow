// How an editor's window stands when it opens: the usual, and over it what the person chose before in this browser.

import { ALL_ROOM } from "./chrome/room.ts";
import { readNotesOpen } from "./notes/height.ts";
import { LINT_BADGES_KEY, NEW_SLIDES_KEY, NEW_SLIDES_MODE_KEY, readChoice, readFlag } from "./ui-prefs.ts";
import type { UiState } from "./ui-state-types.ts";

const NEW_SLIDES_CHOICES = ["blank", "same", "mine"] as const;

const INITIAL: UiState = {
  view: "edit",
  panel: null,
  dock: null,
  dialog: null,
  zoom: "fit",
  fitZoom: 1,
  notesOpen: false,
  notesAsked: false,
  snap: true,
  filmstripOpen: true,
  filmstripAsked: false,
  room: ALL_ROOM,
  galleryOpen: false,
  gallerySlot: null,
  paint: null,
  heldFormat: null,
  text: null,
  contextMenu: null,
  previewStep: null,
  actionsRevision: 0,
  fullScreen: false,
  lintBadges: false,
  newSlides: "blank",
  layoutDesign: null,
  transitionPreview: null,
  seeAs: null,
};

export const startState = (): UiState => ({
  ...INITIAL,
  notesOpen: readNotesOpen(),
  lintBadges: readFlag(LINT_BADGES_KEY, false),
  // Older builds kept only a yes or no.
  newSlides: readChoice(NEW_SLIDES_MODE_KEY, NEW_SLIDES_CHOICES, readFlag(NEW_SLIDES_KEY, false) ? "same" : "blank"),
});
