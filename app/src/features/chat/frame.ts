// The frame round each of the window's two chats (front.ts says which they are), and how one is opened from anywhere. This file is part of
// the window's start, so it names no chat store and no view.

import type { HTMLAttributes } from "react";

import { chatViewInFront, focusComposer, rememberPage } from "./focus";
import { bringToFront, setChatOpen, useFront, type ChatForm } from "./front";

/** What the frame gives the conversation's header to press; what is not there cannot be done now. */
export interface ChatFrameActions {
  form: ChatForm;
  /** Puts the chat away; it goes on, and is there again as it was. */
  fold(): void;
  /** Goes on with this conversation in the other chat; missing where there is no mini chat. */
  move?: () => void;
  /** Shows the same conversation in the Chat view. */
  full(): void;
  /** Other places in the window for the mini chat, for who does not drag it. */
  corners?: { label: string; run: () => void }[];
  /** For the header itself: the mini chat is dragged by it. */
  grip?: HTMLAttributes<HTMLElement>;
}

/** Opens a chat with the cursor in its box, unless `focus` is false: the one in front, or the one `form` names. In front of the Chat view
 * that view is the chat. */
export function openChat({ focus = true, form = useFront.getState().front }: { focus?: boolean; form?: ChatForm } = {}): void {
  rememberPage();
  if (!chatViewInFront()) {
    bringToFront(form);
    setChatOpen(form, true);
  }
  if (focus) focusComposer();
}
