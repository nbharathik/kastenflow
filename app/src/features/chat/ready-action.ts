// An AI action that stands ready in a chat: its name is a chip over the message
// box, and what it says goes along with the person's own words. It is how every
// action that makes or changes something begins, wherever it is picked: the chat
// opens, and nothing runs before Send is pressed.

import { create } from "zustand";

export interface ReadyAction {
  title: string;
  /** What it tells the AI, with the passage it is about. */
  words: string;
  /** What the empty box asks for. */
  ask: string;
  /** The pages its passage is from, so that nothing of a page hidden from AI goes. */
  from: string[];
}

export const ADD_WORDS = "Add your own words, or press Enter to start";

/** By thread. As with the unsent words of a thread, they last as long as the window. */
export const useReadyActions = create<Readonly<Record<string, ReadyAction | undefined>>>()(() => ({}));

export const makeReady = (thread: string, action: ReadyAction): void => useReadyActions.setState({ [thread]: action });
export const dropReady = (thread: string): void => useReadyActions.setState({ [thread]: undefined });

/** The whole message. The person's own words come first: they are what matters most, and what is looked for in the chat later. */
export const withAction = (action: ReadyAction | undefined, own: string): string => (action ? [own.trim(), action.words].filter(Boolean).join("\n\n") : own);
