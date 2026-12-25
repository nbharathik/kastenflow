// A day's first lines as they read in a list of days: to-dos are said as a
// person would say them, not as they are written in the file.

import { dayFrom, dueWords } from "../../lib/dates";
import { TODO_HEADING } from "../../lib/todo-section";

/** A to-do's day, with its time if it has one, and what follows it on the line. */
const DUE = /\s*(?<![^\s(])@(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?(?![\p{L}\p{N}_/-])(\s+(?=[\p{L}\p{N}]))?/gu;

/** The heading a day keeps its to-dos under, before the first of them. */
const HEAD = new RegExp(`^${TODO_HEADING}(?=\\s+[^\\p{Ll}\\s]|\\s.*@\\d{4}-|$)\\s*`, "u");

/** The start of `day`'s page for its row: "To do: Call Anna at 15:00". A to-do for another day keeps that day, in words. */
export function rowWords(excerpt: string, day: string, today = dayFrom()): string {
  const text = excerpt.trim();
  const rest = text.replace(HEAD, "");
  const said = rest.replace(DUE, (_all, due: string, at: string | undefined, more: string | undefined) => {
    const when = due !== day ? ` (${dueWords(due, today, at)})` : at ? ` at ${at}` : "";
    return `${when}${more ? " · " : ""}`;
  });
  return rest !== text && rest ? `To do: ${said.trim()}` : said.trim();
}
