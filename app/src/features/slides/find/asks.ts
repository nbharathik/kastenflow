// What is asked about slides over whatever is open: where to copy them, what to call one that is kept, which kept one to insert, what to call
// a version. Tiny on purpose: the shell reads it at start-up, and the dialogs load with the first question.

import { create } from "zustand";

import type { GivenVersion } from "./given";
import type { SlideRef } from "./slide-ref";

export type SlideAsk =
  | { kind: "copy"; slides: readonly SlideRef[]; onDone?(): void }
  | { kind: "keep"; slide: SlideRef }
  | { kind: "insert"; path: string; after: string }
  | { kind: "version"; path: string }
  | { kind: "look"; path: string; version: GivenVersion };

export const useSlideAsk = create<{ ask: SlideAsk | null }>(() => ({ ask: null }));

export const askSlides = (ask: SlideAsk): void => useSlideAsk.setState({ ask });
export const closeSlideAsk = (): void => useSlideAsk.setState({ ask: null });

/** "Copy to…" for slides of any decks; `onDone` once they are copied. */
export const askCopyTo = (slides: readonly SlideRef[], onDone?: () => void): void => {
  if (slides.length > 0) askSlides({ kind: "copy", slides, ...(onDone ? { onDone } : {}) });
};
