// "Merge into…": the text of a page (or of several) goes to the end of another
// one, their links go along, and they go to the trash, all in one commit that
// one Undo takes back.

import type { NoteMeta } from "../../../lib/vault/types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { titleOf } from "../names";
import { choosePage } from "../overlays/page-choice";
import { usePrefs } from "../prefs";
import { useWorkspace } from "../store";
import { movable, noteAt } from "../tree";
import { undoCommitted } from "../undo";
import { writeEverything } from "./before-exit";
import { showAgain } from "./move-blocks";
import { readLayout } from "./page-layout";

/** The pages and cards of `paths`: a journal day, a project and a chat are more than their text. */
const mergeable = (notes: readonly NoteMeta[], paths: readonly string[]): NoteMeta[] => paths.flatMap((path) => noteAt(notes, path) ?? []).filter(movable);

/** Asks which page, then merges the pages at `paths` into it; true when it was done. */
export async function mergePages(paths: readonly string[]): Promise<boolean> {
  const { client, notes, toast } = useWorkspace.getState();
  const from = mergeable(notes, paths);
  if (!client || from.length === 0) return false;
  if (from.length < paths.length) {
    toast("Only pages and cards can be merged, not a journal day or a project", "failed");
    return false;
  }
  const ids = new Map(from.flatMap((note) => (note.id ? [[note.id, note] as const] : [])));
  const holds = notes.find((note) => note.parent !== null && ids.has(note.parent));
  if (holds) {
    // They would be left without the page they are in.
    toast(`“${titleOf(ids.get(holds.parent!)!)}” has sub-pages. Move them out of it first, then merge it`, "failed");
    return false;
  }
  const what = from.length === 1 ? `“${titleOf(from[0]!)}”` : `${from.length.toLocaleString()} pages`;
  const answer = await choosePage({ label: "Merge into", placeholder: `Merge ${what} into a page…`, kinds: ["page", "card"], leave: paths });
  if (!answer || !("path" in answer)) return false;
  const into = answer.path;
  try {
    // Typing still waiting is part of what is merged, and a commit of its own.
    await writeEverything();
    // A smart page is its code, which another page's text would not be drawn with.
    for (const path of [...paths, into]) {
      const { meta, text } = await client.read(path);
      if (readLayout(splitFrontmatter(text).prefix).layout === "smart") throw new Error(`“${titleOf(meta)}” is a smart page, which can't be merged`);
    }
    const done = await client.mergeNotes(into, [...paths]);
    const ws = useWorkspace.getState();
    // Tabs on the merged pages show the page their text is in now, and nothing keeps their place.
    for (const path of paths) usePrefs.getState().moveFavourite(path, null);
    ws.followMoves(new Map(paths.map((path) => [path, into])));
    const pages = [into, ...done.relinked];
    await showAgain(pages, [done.note.meta]);
    if (useWorkspace.getState().place.path !== into) ws.openPath(into);
    const title = titleOf(done.note.meta);
    toast(`Merged ${what} into “${title}”`, undoCommitted(done.commit, { said: `Took ${what} back out of “${title}”`, then: () => showAgain(pages) }));
    return true;
  } catch (err) {
    toast(`Nothing was merged: ${err instanceof Error ? err.message : String(err)}`, "failed");
    return false;
  }
}
