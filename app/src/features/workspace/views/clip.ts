// A web address kept from a quick box: in the desktop app the page's article
// is kept as an inbox card, and a PDF goes to the PDFs and opens; when neither
// will come, the link is kept instead. A page saved before is said, and saved
// again only when that is pressed.

import type { AlreadySaved, Captured } from "../../../capture/save";
import type { NoteFile, VaultClient } from "../../../lib/vault/types";
import { undoCapture } from "../capture";
import type { UndoNotice } from "../notices";
import { useWorkspace } from "../store";
import { untouched } from "../undo";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** A card's text without what the app itself changes after it is kept: the stamp of the last change, and the addresses of
 * pictures, which become files of the vault once they have come. */
const written = (text: string) => text.replace(/^updated: .*\n/m, "").replace(/(!\[(?:\\.|[^\]\\])*\]\()[^)\s]*/g, "$1");

/** Whether nobody changed the card since it was kept. That its pictures came meanwhile is no change of a person's. */
async function asKept(note: NoteFile, client: VaultClient): Promise<boolean> {
  const now = await client.read(note.meta.path).catch(() => null);
  if (!now || written(now.text) !== written(note.text)) return false;
  // As it is now: only words that are not in the file yet are left to look for.
  return untouched(now);
}

/** Undo for a card just kept: it goes to the trash, unless something was written in it since. */
export function undoKept(note: NoteFile): UndoNotice {
  const { path } = note.meta;
  let bin: string | null = null;
  return {
    label: "Undo",
    fits: () => {
      const { client } = useWorkspace.getState();
      return client ? asKept(note, client) : false;
    },
    run: async (say) => {
      bin = await useWorkspace.getState().trash(path, true, say);
      return bin;
    },
    again: (say) => (bin === null ? false : useWorkspace.getState().restore(bin, say)),
  };
}

/** Says that `note` was kept, with Undo and Open. */
export function sayKept(text: string, note: NoteFile): void {
  const { toast, openPath } = useWorkspace.getState();
  toast(text, { action: undoKept(note), open: () => openPath(note.meta.path) });
}

/** Keeps the page at `url` once more, as a snapshot that points back at the first card. */
export async function keepSnapshot(url: string, title: string): Promise<void> {
  const { client, noteChanged, toast } = useWorkspace.getState();
  if (!client) return;
  try {
    const outcome = await client.clipPage(url, true);
    if (outcome.kind === "saved") {
      noteChanged(outcome.note.meta);
      sayKept(`Saved another snapshot of “${title}”`, outcome.note);
    } else if (outcome.kind === "pdf") {
      // The address leads to a PDF by now.
      await (await import("../../sources/keep-pdf")).keepPdf(outcome.url);
    }
  } catch (err) {
    toast(message(err), "failed");
  }
}

/** Says that the page is saved already, in the card at `path`, and that nothing was saved now. */
export function sayAlready({ url, day }: AlreadySaved, path: string, title: string): void {
  const { toast, openPath } = useWorkspace.getState();
  toast(`Already saved${day ? ` on ${day}` : ""}: “${title}”`, { action: { label: "Save another snapshot", run: () => keepSnapshot(url, title) }, open: () => openPath(path) });
}

/** Says that only the link was kept, and why the page was not; with the card it is in, that can be undone. */
export const sayLinkOnly = (why: string, kept?: NoteFile): void =>
  useWorkspace.getState().toast(`Kept the link: the page could not be clipped (${why})`, kept ? undoCapture(kept) : undefined);

/** Keeps the page or PDF at `address`, or its link when it will not come. A page saved before is not saved again: the answer is its card. */
export async function clipOrKeep(address: string): Promise<Captured | null> {
  const { client, create, noteChanged } = useWorkspace.getState();
  if (!client) return null;
  const url = address.trim();
  const place = "Inbox";
  try {
    const outcome = await client.clipPage(url);
    if (outcome.kind === "existing") {
      const { path, title, captured } = outcome.existing[0]!;
      sayAlready({ url, day: captured }, path, title);
      return { path, title, place };
    }
    if (outcome.kind === "saved") {
      const { meta } = outcome.note;
      noteChanged(meta);
      sayKept(`Clipped “${meta.title}” to the Inbox`, outcome.note);
      return { path: meta.path, title: meta.title, place };
    }
    // A PDF opens in the reader at once.
    const { path } = await (await import("../../sources/keep-pdf")).fetchPdf(outcome.url);
    return { path, title: path.slice(path.lastIndexOf("/") + 1), place: "your PDFs", open: true };
  } catch (err) {
    const kept = await create({ kind: "card", title: url }, false);
    if (!kept) return null;
    sayLinkOnly(message(err), kept);
    return { path: kept.meta.path, title: kept.meta.title, place };
  }
}
