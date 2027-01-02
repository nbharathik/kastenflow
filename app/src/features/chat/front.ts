// The window has two chats. The mini chat is a small window over the page; the round button at the lower right opens and folds it. The
// main chat is a column at the side; the button at the top right opens and closes it. Each is open or not on its own and has a
// conversation of its own. The one used last is in front: the chat's key, what a page asks the AI and "Add to chat" go to that one. This
// file is part of the window's start, so it names no chat store and no view.

import { create } from "zustand";

import { useShell } from "../../lib/store";
import { usePanelPrefs } from "./panel-prefs";

/** "popup" is the mini chat, "side" the main one. */
export type ChatForm = "popup" | "side";

export const otherChat = (form: ChatForm): ChatForm => (form === "popup" ? "side" : "popup");

interface Front {
  front: ChatForm;
  /** The mini chat has the whole foot of a very narrow window, where the round button would be. */
  sheet: boolean;
  /** The window has no room for a column: the main chat stands over the page, so only one of the two can be open. */
  over: boolean;
}

/** The chat used last, also before the app was closed. Without the round button there is no mini chat. */
function usedLast(): ChatForm {
  const { button, form } = usePanelPrefs.getState();
  return button ? form : "side";
}

export const useFront = create<Front>()(() => ({ front: usedLast(), sheet: false, over: false }));

export function chatIsOpen(form: ChatForm): boolean {
  const { miniOpen, chatOpen } = useShell.getState();
  return form === "popup" ? miniOpen : chatOpen;
}

export function setChatOpen(form: ChatForm, open: boolean): void {
  const { toggleMini, toggleChat } = useShell.getState();
  (form === "popup" ? toggleMini : toggleChat)(open);
}

/** Folds both in one step, so that the one in front stays the one in front. */
export function foldBoth(): void {
  useShell.setState({ miniOpen: false, chatOpen: false });
}

/** The chat is used: what comes next goes to it. */
export function bringToFront(form: ChatForm): void {
  if (useFront.getState().front === form) return;
  useFront.setState({ front: form });
  usePanelPrefs.getState().set({ form });
}

/** Where the main chat stands over the page, the one in front stays and the other folds. */
function oneOfThem(): void {
  const { front, over } = useFront.getState();
  if (over && chatIsOpen("popup") && chatIsOpen("side")) setChatOpen(otherChat(front), false);
}

// The one that opens comes to the front, and one that is left open alone is in front.
useShell.subscribe((now, was) => {
  if (now.miniOpen === was.miniOpen && now.chatOpen === was.chatOpen) return;
  if (now.chatOpen && (!was.chatOpen || !now.miniOpen)) bringToFront("side");
  else if (now.miniOpen && (!was.miniOpen || !now.chatOpen)) bringToFront("popup");
  oneOfThem();
});
useFront.subscribe(oneOfThem);

usePanelPrefs.subscribe((now, was) => {
  if (now.button || !was.button) return;
  setChatOpen("popup", false);
  bringToFront("side");
});
