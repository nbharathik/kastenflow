// Which dialog about animations is open: the panel of one, the gallery to pick from, or the box that asks for one. Pages, slides, boards
// and the chat open them from here, so this file stays small; what draws them is loaded with the first that opens (Dialogs.tsx).

import { create } from "zustand";

/** Puts an animation where it was asked for: its path in the vault, and the words that say what it shows. */
export type InsertAnimation = (path: string, title: string) => void;

export interface GalleryRequest {
  insert?: InsertAnimation;
}

export interface AskRequest {
  /** What is asked for, when it is known already: it is made at once. */
  words?: string;
  /** What it is about: the picked text, or the part of the page around it. */
  context?: string;
  /** The page `context` is from, so that nothing of a page hidden from AI is sent. */
  page?: string;
  /** An animation to change instead of a new one. */
  from?: string;
  insert?: InsertAnimation;
}

export type AnimationDialog =
  | { kind: "panel"; path: string; code: boolean }
  | ({ kind: "gallery" } & GalleryRequest)
  | ({ kind: "ask" } & AskRequest)
  | { kind: "write"; insert?: InsertAnimation };

interface State {
  dialog: AnimationDialog | null;
  close(): void;
}

export const useAnimationDialog = create<State>((set) => ({ dialog: null, close: () => set({ dialog: null }) }));

const show = (dialog: AnimationDialog) => useAnimationDialog.setState({ dialog });

/** What it is called, how it starts, its inputs and its program. `code` begins at the program. */
export const openAnimationPanel = (path: string, { code = false } = {}) => show({ kind: "panel", path, code });
/** The animations of the vault and the ready examples, to put one in or to keep one. */
export const openAnimationGallery = (request: GalleryRequest = {}) => show({ kind: "gallery", ...request });
/** Asks a model for one in words, or for a change to one. */
export const askForAnimation = (request: AskRequest = {}) => show({ kind: "ask", ...request });
/** An empty program to write by hand; it is kept with the first save. */
export const writeAnimationByHand = (insert?: InsertAnimation) => show({ kind: "write", insert });
