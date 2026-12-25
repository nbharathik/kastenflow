// The Undo of a change made in the text of pages: each page's text as it was
// before, as long as nothing was written in any of them since.

import type { NoteFile, VaultClient } from "../../../lib/vault/types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import type { UndoNotice } from "../notices";
import { useWorkspace } from "../store";
import { untouched } from "../undo";
import { takeIn } from "./open-page";

/** A page's text changed: how it was, and the page as it was saved. */
export interface BodyChange {
  was: NoteFile;
  saved: NoteFile;
}

/** Takes a page as it was saved into the list and into where it is open. */
export function landed(note: NoteFile): void {
  useWorkspace.getState().noteChanged(note.meta);
  takeIn(note);
}

export const allUntouched = async (notes: readonly NoteFile[]): Promise<boolean> => (await Promise.all(notes.map((note) => untouched(note)))).every(Boolean);

/** Puts each page's text back. False when one of them changed meanwhile and was left as it is. */
export async function putBodiesBack(client: VaultClient, changes: readonly BodyChange[]): Promise<boolean> {
  let all = true;
  for (const { was, saved } of changes) {
    const { status, note } = await client.saveBody(saved.meta.path, splitFrontmatter(was.text).body, saved.hash);
    landed(note);
    if (status === "conflict") all = false;
  }
  return all;
}

/** The Undo for these changes; `then` runs once they are taken back. */
export const bodiesBack = (client: VaultClient, changes: readonly BodyChange[], then?: () => void): UndoNotice => ({
  label: "Undo",
  fits: () => allUntouched(changes.map((change) => change.saved)),
  run: () => putBodiesBack(client, changes).finally(then),
});
