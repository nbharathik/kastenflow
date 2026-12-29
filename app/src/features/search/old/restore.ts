// Putting removed text back: into its page, under the heading it stood under
// while that is still there, else at the end. A page that is gone comes back
// first, from the trash or from history.

import type { VaultClient } from "../../../lib/vault/types";
import type { NoteFile, OldText } from "../../../lib/vault/types";
import { hasHeading } from "../../dashboard/todo-actions";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { flushPath, takeIn } from "../../workspace/page/open-page";
import { reloadLists } from "../../workspace/reload";
import { useWorkspace } from "../../workspace/store";
import { untouched } from "../../workspace/undo";
import { headingOver } from "./words";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const bodyOf = (note: NoteFile) => splitFrontmatter(note.text).body;
const holds = (note: NoteFile, text: string) => bodyOf(note).replace(/\r\n/g, "\n").includes(text);

function landed(note: NoteFile): void {
  useWorkspace.getState().noteChanged(note.meta);
  takeIn(note);
}

async function putBack(client: VaultClient, hit: OldText): Promise<void> {
  const { path, text } = hit;
  // What is typed in the page is written first, so the text goes into the page as it is.
  await flushPath(path);
  const was = await client.read(path);
  const old = await client.version(hit.before, path).catch(() => null);
  const over = old === null ? null : headingOver(splitFrontmatter(old).body, text);
  const heading = over !== null && hasHeading(bodyOf(was), over) ? over : null;
  const saved = await client.append(path, text, heading);
  landed(saved);
  useWorkspace.getState().toast(`Put back in “${saved.meta.title}”, ${heading ? `at the end of “${heading}”` : "at the end of the page"}`, {
    label: "Undo",
    fits: () => untouched(saved),
    run: async () => {
      const { status, note } = await client.saveBody(path, bodyOf(was), saved.hash);
      landed(note);
      return status !== "conflict";
    },
  });
}

/** The page as it was last, from the trash if it is there, else from the version that still has the text. */
async function pageBack(client: VaultClient, hit: OldText): Promise<{ note: NoteFile; from: string }> {
  const kept = (await client.listTrash()).filter((item) => item.original === hit.path).sort((a, b) => b.when.localeCompare(a.when))[0];
  if (kept) return { note: await client.restore(kept.trashed), from: "the trash" };
  if ((await client.version(hit.before, hit.path).catch(() => null)) !== null) return { note: await client.restoreVersion(hit.path, hit.before), from: "history" };
  // It had another name then: a page of its own keeps the text.
  const { create } = useWorkspace.getState();
  const made = await create({ kind: "page", title: hit.title, body: hit.text }, false);
  if (!made) throw new Error(`“${hit.title}” could not be made again`);
  return { note: made, from: "history" };
}

async function bringBack(client: VaultClient, hit: OldText): Promise<void> {
  const { note, from } = await pageBack(client, hit);
  // The page may have lost the text before it went itself.
  const missing = !holds(note, hit.text);
  const whole = missing ? await client.append(note.meta.path, hit.text) : note;
  landed(whole);
  // Its sub-pages came back with it.
  await reloadLists();
  const { toast, trash } = useWorkspace.getState();
  toast(`Brought “${whole.meta.title}” back from ${from}${missing ? ", with the text at its end" : ""}`, {
    label: "Undo",
    fits: () => untouched(whole),
    run: (say) => trash(whole.meta.path, false, say),
  });
}

/** Puts the text back and says where. False when that did not work, and says why. */
export async function restoreOld(hit: OldText): Promise<boolean> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return false;
  try {
    await (hit.gone ? bringBack(client, hit) : putBack(client, hit));
    return true;
  } catch (err) {
    toast(`The text was not put back. ${message(err)}`, "failed");
    return false;
  }
}
