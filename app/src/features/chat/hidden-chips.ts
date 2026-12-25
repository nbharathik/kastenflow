// Which chips of a chat stand for something hidden from AI. The app looks
// again before anything is sent; this is what the window says beforehand.

import type { ContextChip } from "./types";

/** The pages and files `chip` stands for; none for a tag or a search, whose pages are found as it is sent. */
export function chipPaths(chip: ContextChip): string[] {
  if (chip.selection) return chip.selection.source.path ? [chip.selection.source.path] : [];
  if (chip.kind === "tag" || chip.kind === "search" || chip.kind === "attachment") return [];
  return chip.kind === "cards" ? chip.ref : chip.ref.slice(0, 1);
}

/** What the chat says on a chip that will not be sent, or not whole; null when all of it goes. */
export function notSent(chip: ContextChip, hidden: ReadonlySet<string>): string | null {
  const paths = chipPaths(chip);
  const gone = paths.filter((path) => hidden.has(path)).length;
  if (gone === 0) return null;
  return gone === paths.length ? "Hidden from AI, so it will not be sent" : `${gone} of ${paths.length} are hidden from AI, so they will not be sent`;
}
