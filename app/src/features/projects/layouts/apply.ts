// Putting a layout on a project's page: what waits in an open editor is saved
// first, the page is read and written once on what was read, and the editors
// that show it take the change in. Undo writes the text back as it was, while
// nothing else was written in it.

import type { NoteFile, NoteMeta } from "../../../lib/vault/types";
import { bodyUnder, splitFrontmatter } from "../../pages/markdown/frontmatter";
import { linkedNote, pageLinks } from "../../workspace/page/page-links";
import { flushPath, takeIn } from "../../workspace/page/open-page";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { projectNotes } from "../../workspace/tree";
import type { Say } from "../../workspace/undo";
import { LAYOUTS, withLayout, type LayoutId, type PageToLink } from "./layouts";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** `note` as a link from the page at `from`, with the names a link there may have for it. */
function toLink(note: NoteMeta, from: string): PageToLink {
  const path = note.path.replace(/\.(?:md|markdown)$/i, "");
  // A title others share names this page only where a link by it comes here.
  const byTitle = linkedNote(from, note.title)?.path === note.path ? [note.title] : [];
  const link = pageLinks(() => from).linkText?.({ title: titleOf(note), icon: "", path: note.path }) ?? titleOf(note);
  return { link, names: [...byTitle, path, note.path] };
}

/** The project's pages at its top, as links from its page. */
export const pagesToLink = (project: NoteMeta): PageToLink[] =>
  projectNotes(useWorkspace.getState().notes, project)
    .filter((n) => n.kind === "page")
    .map((n) => toLink(n, project.path));

/** Writes `change` of the page's text; the text before and after, or null when nothing was written. */
async function write(path: string, change: (body: string) => string | null): Promise<{ before: string; after: string } | null> {
  const { client, noteChanged } = useWorkspace.getState();
  if (!client) return null;
  await flushPath(path);
  const file: NoteFile = await client.read(path);
  const { prefix, body } = splitFrontmatter(file.text);
  const next = change(body);
  if (next === null) return null;
  const { status, note } = await client.saveBody(path, bodyUnder(prefix, next), file.hash);
  noteChanged(note.meta);
  takeIn(note);
  if (status === "conflict") throw new Error("The page changed meanwhile. Try again.");
  return { before: body, after: splitFrontmatter(note.text).body };
}

/** Puts the text back to `to` while it is still `from`. */
const back = (path: string, from: string, to: string) => async (say: Say) => {
  try {
    const done = await write(path, (body) => (body === from ? to : null));
    if (!done) say("The page was changed since, so its layout stays. Its earlier version is in the history.", "failed");
    return done !== null;
  } catch (err) {
    say(message(err), "failed");
    return false;
  }
};

/** Gives the project's page this layout; true when it did. */
export async function applyLayout(project: NoteMeta, id: LayoutId): Promise<boolean> {
  const { toast } = useWorkspace.getState();
  const { name } = LAYOUTS.find((l) => l.id === id)!;
  const pages = id === "sub-pages" ? pagesToLink(project) : [];
  if (id === "sub-pages" && pages.length === 0) {
    toast("This project has no pages to link yet.");
    return false;
  }
  try {
    const done = await write(project.path, (body) => withLayout(body, id, toLink(project, project.path), pages));
    if (!done) {
      toast(id === "sub-pages" ? "Every page of the project is linked here already." : "The page has these views already.");
      return false;
    }
    toast(`Layout: ${name}`, { label: "Undo", run: back(project.path, done.after, done.before), again: back(project.path, done.before, done.after) });
    return true;
  } catch (err) {
    toast(message(err), "failed");
    return false;
  }
}
