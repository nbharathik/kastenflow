// The section of a page its loose to-dos are added to: "To-dos", made at the
// end of the page the first time.

import { splitFrontmatter } from "../features/pages/markdown/frontmatter";
import type { NoteFile, VaultClient } from "./vault/types";

/** The heading a page keeps its own to-dos under. */
export const TODO_HEADING = "To-dos";

/** Whether the body has a heading called `heading`, at any level. */
export function hasHeading(body: string, heading: string): boolean {
  const wanted = heading.trim().toLowerCase();
  let fence = false;
  for (const line of body.split(/\r?\n/)) {
    if (/^\s{0,3}(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (m && m[1]!.trim().toLowerCase() === wanted) return true;
  }
  return false;
}

/** Adds to-dos, as Markdown, at the end of the page's section for them. */
export async function appendTodos(client: Pick<VaultClient, "read" | "append">, path: string, markdown: string): Promise<{ note: NoteFile; before: NoteFile }> {
  const before = await client.read(path);
  const there = hasHeading(splitFrontmatter(before.text).body, TODO_HEADING);
  const note = await client.append(path, there ? markdown : `## ${TODO_HEADING}\n\n${markdown}`, there ? TODO_HEADING : null);
  return { note, before };
}
