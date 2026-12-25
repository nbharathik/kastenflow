// What the vault check found, as a person reads it: the kind of a problem in
// plain words, and which problems are still there. The check reads every file,
// so it is not run again after each change: a link whose page was made since is
// left out from the pages the window knows, and is back when that page goes.

import type { NoteMeta, Problem } from "../../lib/vault/types";

const WORDS: Record<string, string> = {
  unreadable: "Cannot be read",
  "left-out": "Not backed up",
  frontmatter: "Properties",
  "duplicate-id": "Copied page",
  "unresolved-link": "Broken link",
  "ambiguous-link": "Unclear link",
  board: "Whiteboard",
  "board-node": "Whiteboard",
  deck: "Slides",
  "deck-image": "Slides",
  diagram: "Diagram",
  "diagram-picture": "Diagram",
  animation: "Animation",
  git: "History",
  remote: "Backup",
  synced: "Vault folder",
  name: "File name",
  "case-twin": "File name",
  comments: "Comments",
  "comments-orphan": "Comments",
  highlights: "Highlights",
  "highlights-orphan": "Highlights",
  collection: "Collection",
  "collection-reference": "Collection",
  bibliography: "Bibliography",
  "bibliography-duplicate": "Bibliography",
};

/** The kind of a problem in a word or two. */
export const kindWords = (kind: string): string => WORDS[kind] ?? "Other";

/** A link to a page that is not there, as the check says it. */
const MISSING_NOTE = /^\[\[(.+?)\]\] points to no note$/;

/** The page a broken link names; null for every other problem. */
export function missingTitle({ kind, detail }: Problem): string | null {
  if (kind !== "unresolved-link") return null;
  return MISSING_NOTE.exec(detail)?.[1]?.split("#")[0]?.trim() || null;
}

/** The problems that are still there, going by the pages there are now. A link written twice in a page is told once. */
export function stillThere(found: readonly Problem[], notes: readonly NoteMeta[]): Problem[] {
  const told = new Set<string>();
  const problems = found.filter(({ kind, path, detail }) => {
    const said = JSON.stringify([kind, path, detail]);
    return !told.has(said) && told.add(said);
  });
  if (!problems.some((problem) => missingTitle(problem) !== null)) return problems;
  const names = new Set(notes.flatMap(({ title, path }) => [title.trim().toLowerCase(), path.toLowerCase(), path.replace(/\.md$/, "").toLowerCase()]));
  return problems.filter((problem) => !names.has(missingTitle(problem)?.toLowerCase() ?? ""));
}
