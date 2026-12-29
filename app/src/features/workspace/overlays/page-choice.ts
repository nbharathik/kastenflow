// Asking the person for a page: whoever needs one waits for the answer, and
// the dialog (PageChooser.tsx) loads when it is asked for.

import { create } from "zustand";

export interface PageQuestion {
  /** The dialog's name, e.g. "Move to page". */
  label: string;
  placeholder: string;
  /** Kinds of note that can be chosen. */
  kinds: readonly string[];
  /** Pages left out, by path: the one it is asked from. */
  leave: readonly string[];
  /** Offers to make a page of the typed words. */
  canCreate?: boolean;
}

/** The page at a path, or a new one with this title. */
export type PageAnswer = { path: string } | { title: string };

interface PageChoiceState {
  question: PageQuestion | null;
  waiting: ((answer: PageAnswer | null) => void) | null;
  answer(answer: PageAnswer | null): void;
}

export const usePageChoice = create<PageChoiceState>()((set, get) => ({
  question: null,
  waiting: null,
  answer(answer) {
    const { waiting } = get();
    set({ question: null, waiting: null });
    waiting?.(answer);
  },
}));

/** Asks for a page; null when the person closes the dialog. Asking again gives up the question before. */
export function choosePage(question: PageQuestion): Promise<PageAnswer | null> {
  usePageChoice.getState().answer(null);
  return new Promise((resolve) => usePageChoice.setState({ question, waiting: resolve }));
}
