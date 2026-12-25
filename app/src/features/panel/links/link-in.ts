// "Link it": the first plain mention of a page in another page becomes a
// link, and can be taken back while that page is as it was left.

import type { NoteMeta, VaultClient } from "../../../lib/vault/types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { directoryOf, placeOf } from "../../workspace/links";
import { flushPath, takeIn } from "../../workspace/page/open-page";
import { useWorkspace } from "../../workspace/store";
import { NoLongerFits } from "../../workspace/take-back";
import { linkMention } from "./link-mention";

/** A page a link was put in. */
export interface LinkedIn {
  path: string;
  title: string;
  /** Its body before, and its hash after: enough to put it back. Null when the link was joined with a change from elsewhere. */
  undo: { body: string; hash: string } | null;
}

/** Links the first plain mention of `note` in the note at `path`, by path
 * when its title from there would find another page; null when none is left. */
export async function linkIn(client: VaultClient, path: string, note: NoteMeta): Promise<LinkedIn | null> {
  // That page may be open too, and be typed in.
  await flushPath(path);
  const file = await client.read(path);
  const named = directoryOf(useWorkspace.getState().notes).targetFor(note, placeOf(file.meta));
  const { body } = splitFrontmatter(file.text);
  const next = linkMention(body, note.title, named.alias ? named.target : undefined);
  if (next === null) return null;
  const saved = await client.saveBody(path, next, file.hash);
  useWorkspace.getState().noteChanged(saved.note.meta);
  takeIn(saved.note);
  if (saved.status === "conflict") throw new Error(`“${file.meta.title}” changed meanwhile, so the link went into a copy`);
  return { path, title: file.meta.title, undo: saved.status === "written" ? { body, hash: saved.note.hash } : null };
}

/** Whether the page is still as the link left it. */
export async function stillLinked(client: VaultClient, { path, undo }: LinkedIn): Promise<boolean> {
  if (!undo) return false;
  await flushPath(path);
  return (await client.read(path)).hash === undo.hash;
}

/** Puts the page's words back as they were before the link, as a new change. */
export async function unlinkIn(client: VaultClient, linked: LinkedIn): Promise<true> {
  const changed = () => new NoLongerFits(`Not undone: “${linked.title}” changed since`);
  if (!linked.undo || !(await stillLinked(client, linked))) throw changed();
  const saved = await client.saveBody(linked.path, linked.undo.body, linked.undo.hash);
  useWorkspace.getState().noteChanged(saved.note.meta);
  takeIn(saved.note);
  if (saved.status === "conflict") throw changed();
  return true;
}
