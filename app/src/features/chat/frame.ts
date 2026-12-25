// The frame round the window's chat: a pop-up over the page, or a column at its side. It is one chat either way, and the Chat view
// shows the same one in full. This file is part of the window's start, so it names no chat store and no view.

import type { HTMLAttributes } from "react";
import { create } from "zustand";

import { useShell } from "../../lib/store";
import { focusComposer, rememberPage } from "./focus";

export type ChatForm = "popup" | "side";

/** The form the chat has now, which is the pop-up wherever there is no room for a column. `sheet`: a very narrow window, where the pop-up goes from edge to edge at the bottom. */
export const useFrame = create<{ form: ChatForm; sheet: boolean }>()(() => ({ form: "popup", sheet: false }));

/** What the frame gives the conversation's header to press; what is not there cannot be done now. */
export interface ChatFrameActions {
  form: ChatForm;
  /** Puts the chat away; it goes on, and is there again as it was. */
  fold(): void;
  /** Shows the same chat at the side; missing where the window has no room for that. */
  side?: () => void;
  popup?: () => void;
  /** Shows the same chat in the Chat view. */
  full(): void;
  /** Other places in the window for the pop-up, for who does not drag it. */
  moves?: { label: string; run: () => void }[];
  /** For the header itself: the pop-up is dragged by it. */
  grip?: HTMLAttributes<HTMLElement>;
}

/** Opens the chat in the form the person has, with the cursor in its box unless `focus` is false. */
export function openChat({ focus = true }: { focus?: boolean } = {}): void {
  rememberPage();
  useShell.getState().toggleChat(true);
  if (focus) focusComposer();
}
