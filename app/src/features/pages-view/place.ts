// Putting a view of picked pages in a page: in the text of one that is open, as
// a step of its own undo, or at the end of the file of one that is not, as one
// change with one Undo. The picked pages themselves are never written to.

import type { EditorView } from "@milkdown/kit/prose/view";

import type { NoteMeta, VaultClient } from "../../lib/vault/types";
import type { NewPagesView } from "../pages/editor/pages-view/ops";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { directoryOf, placeOf } from "../workspace/links";
import { pageInsert, reloadOpenPage } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { NoLongerFits } from "../workspace/take-back";
import { noteAt } from "../workspace/tree";
import { undoCommitted, type UndoAction } from "../workspace/undo";
import { makeForm } from "./form";

export type { NewPagesView } from "../pages/editor/pages-view/ops";

const NOT_NOW = "This page cannot be changed right now.";

/** Why a view in the page at `path` may not be put in or changed; null when it may. */
export function refusal(path: string | null): string | null {
  return path !== null && noteAt(useWorkspace.getState().notes, path)?.locked ? "This page is locked. Unlock it from its menu first." : null;
}

/** The links from the page at `path` to these pages: a title, or a path with the title where the title alone would not find it. */
export function linksTo(path: string, pages: readonly NoteMeta[]): string[] {
  const { notes } = useWorkspace.getState();
  const page = noteAt(notes, path);
  const from = page ? placeOf(page) : { path, project: null };
  return pages.map((note) => directoryOf(notes).inner(note, from));
}

/**
 * Puts a view in the open page: by its editor, or by its path when only that is known. `path` with an
 * editor names its page, for the lock. Answers with the reason when it was refused, and null when it is in.
 */
export function insertView(page: EditorView | string, request: NewPagesView, path: string | null = typeof page === "string" ? page : null): Promise<string | null> {
  return settle(async () => {
    const why = refusal(path);
    if (why) return why;
    if (typeof page === "string") return pageInsert(page)?.(request) ? null : NOT_NOW;
    // An editor is there already, so this loads nothing.
    const { insertPagesView } = await import("../pages/editor/pages-view/ops");
    return !page.isDestroyed && insertPagesView(page, request) ? null : NOT_NOW;
  });
}

const settle = async (work: () => Promise<string | null>): Promise<string | null> => {
  try {
    return await work();
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
};

/** Whether the vault cannot make a commit of several changes: its history is off, or it is the browser preview. */
const noCommits = (err: unknown) => /needs the (?:vault's history|desktop app)/.test(err instanceof Error ? err.message : String(err));

/** Adds a view to the end of a page that is not open, as one change. Gives the way back; throws the reason when it was refused. */
export async function appendView(client: VaultClient, path: string, { kind, links, settings }: Omit<NewPagesView, "replace">): Promise<UndoAction> {
  const why = refusal(path);
  if (why) throw new Error(why);
  const markdown = makeForm(kind, links, settings);
  const shown = async () => {
    reloadOpenPage(path);
    await useWorkspace.getState().refresh();
  };
  const before = await client.read(path);
  try {
    const run = await client.runBatch([{ kind: "append", path, markdown }], `Put ${links.length === 1 ? "1 page" : `${links.length} pages`} in a view`);
    await shown();
    const back = undoCommitted(run.commit, { then: shown });
    if (back) return back;
  } catch (err) {
    if (!noCommits(err)) throw err;
    await client.append(path, markdown);
    await shown();
  }
  const after = splitFrontmatter((await client.read(path)).text).body;
  return {
    run: async () => {
      const now = await client.read(path);
      if (splitFrontmatter(now.text).body !== after) throw new NoLongerFits("The page changed since");
      await client.saveBody(path, splitFrontmatter(before.text).body, now.hash);
      await shown();
      return true;
    },
  };
}
