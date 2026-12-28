// What a list says a journal day holds, in one line. A day that starts with
// its to-dos reads "Call Anna and 2 more to-dos", without the heading over
// them or the marks of their days.

import { daysInWords } from "./dates";
import { rowName, withoutDay } from "./repeat";
import type { TaskRow } from "./vault/types";

const HEADING = /^To-?dos?:?\s+/i;

/** `excerpt` is the start of the page as one run of words; `todos` the to-dos of that page, in its order. */
export function dayLine(excerpt: string, todos: readonly Pick<TaskRow, "text" | "due">[]): string {
  const words = excerpt.trim();
  const rest = words.replace(HEADING, "");
  const first = todos[0];
  if (first && rest.startsWith(first.text.trim())) {
    const more = todos.length - 1;
    return `${rowName(first)}${more > 0 ? ` and ${more} more to-do${more === 1 ? "" : "s"}` : ""}`;
  }
  return daysInWords(todos.length > 0 && rest !== words ? withoutDay(rest) : words);
}
