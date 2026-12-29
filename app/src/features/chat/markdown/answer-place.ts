// Which answer a piece of Markdown belongs to, for a block that does more than show text (an animation). Markdown shown elsewhere, such
// as in the page editor's panel, belongs to none.

import { createContext } from "react";

export interface AnswerPlace {
  thread: string;
  answer: string;
  /** The answer is still being written. */
  live: boolean;
}

export const AnswerPlaceContext = createContext<AnswerPlace | null>(null);
