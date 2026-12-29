// What goes to the trash with a project, in words: said before it goes, and on
// its row in the trash.

import type { ProjectContents } from "../../../lib/vault/types";

const some = (n: number, one: string) => (n === 0 ? [] : [`${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`]);

/** `5 pages`, `1 whiteboard`: each kind that there is any of. */
const parts = (c: ProjectContents): string[] => [...some(c.pages, "page"), ...some(c.boards, "whiteboard"), ...some(c.decks, "deck"), ...some(c.diagrams, "diagram"), ...some(c.files, "other file")];

const listed = (words: string[]): string => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)!}`);

/** "5 pages, 1 whiteboard and 1 deck"; nothing for a project with nothing in it. */
export const contentsWords = (c: ProjectContents): string => listed(parts(c));

/** "ToolBIM, 5 pages, 1 whiteboard and 1 deck go to the trash." */
export function goesWords(title: string, c: ProjectContents): string {
  const all = [title, ...parts(c)];
  return `${listed(all)} ${all.length === 1 ? "goes" : "go"} to the trash.`;
}

/** "ToolBIM goes with 5 pages and 1 whiteboard.": for a project among other pages; without counts, with everything in it. */
export function takesWords(title: string, c: ProjectContents | null): string {
  return `${title} goes with ${(c && contentsWords(c)) || "everything in it"}.`;
}
