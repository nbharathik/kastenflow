// Which answer a block of Markdown stands in. Only the chat says so: a
// widget is drawn live there, and is text in every other place that shows
// Markdown (an update's notes, a card in the Inbox).

import { createContext } from "react";

export interface AnswerScope {
  thread: string;
  /** The answer's message id. */
  answer: string;
}

export const AnswerScopeContext = createContext<AnswerScope | null>(null);
