// A block from an answer into a page: at its end, through the vault's own
// append, or as the start of a new page. Each is one change with its Undo.

import type { NoteFile } from "../../../lib/vault/types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { titleOf } from "../../workspace/names";
import { takeIn } from "../../workspace/page/open-page";
import { useWorkspace } from "../../workspace/store";
import { untouched } from "../../workspace/undo";
import { refusals } from "./answer";
import { fenceOf } from "./fence";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** The body of `after` without the block at its end; null when the block is not what it ends with. */
function without(after: string, fence: string): string | null {
  const body = after.replace(/\r\n/g, "\n").trimEnd();
  if (!body.endsWith(fence)) return null;
  // Cut from the text as it stands, so that its own line ends stay.
  const lines = after.trimEnd().split("\n");
  const kept = lines.slice(0, lines.length - fence.split("\n").length).join("\n").trimEnd();
  return kept ? `${kept}${after.includes("\r\n") ? "\r\n" : "\n"}` : "";
}

/** The words shown when a block cannot go into a page; null when it can. */
function refused(source: string): string | null {
  const [why] = refusals(source);
  return why ? `The block was not added: ${why}` : null;
}

/** Adds the block at the end of the page at `path`. Whether it went. */
export async function addToPage(path: string, source: string): Promise<boolean> {
  const { client, noteChanged, toast, openPath } = useWorkspace.getState();
  if (!client) return false;
  const no = refused(source);
  if (no) {
    toast(no, "failed");
    return false;
  }
  const fence = fenceOf(source);
  let note: NoteFile;
  try {
    note = await client.append(path, fence);
  } catch (err) {
    toast(`The block was not added: ${message(err)}`, "failed");
    return false;
  }
  noteChanged(note.meta);
  const before = without(splitFrontmatter(note.text).body, fence);
  const text = `Added the block to “${titleOf(note.meta)}”`;
  if (before === null) toast(text, { label: "Open", run: () => openPath(note.meta.path) });
  else
    toast(text, {
      label: "Undo",
      fits: () => untouched(note),
      run: async (say) => {
        const { status, note: saved } = await client.saveBody(note.meta.path, before, note.hash);
        if (status === "conflict") return false;
        takeIn(saved);
        useWorkspace.getState().noteChanged(saved.meta);
        say(`Took the block out of “${titleOf(saved.meta)}”`);
        return true;
      },
    });
  return true;
}

/** Starts a new page with the block and opens it. Whether it was made. */
export async function addToNewPage(source: string, title = ""): Promise<boolean> {
  const { create, trash, toast } = useWorkspace.getState();
  const no = refused(source);
  if (no) {
    toast(no, "failed");
    return false;
  }
  const made = await create({ kind: "page", title: title.trim() || "New page", body: `${fenceOf(source)}\n` });
  if (!made) return false;
  toast(`Made “${titleOf(made.meta)}” with the block`, { label: "Undo", run: (say) => trash(made.meta.path, false, say), fits: () => untouched(made) });
  return true;
}
