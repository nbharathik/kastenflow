// Quick capture of a web address: in the desktop app the page's article is
// kept as an inbox card, and a PDF goes to the PDFs and opens; when neither
// will come, the link is kept instead.

import { PdfAddress } from "../../../lib/vault/collection-types";
import type { NoteFile } from "../../../lib/vault/types";
import { undoCapture } from "../capture";
import { useWorkspace } from "../store";

/** The page at `url` kept in the Inbox; for a PDF's address, the PDF. */
async function clip(url: string): Promise<NoteFile | { path: string }> {
  const { client, noteChanged, toast } = useWorkspace.getState();
  try {
    const note = await client!.clipUrl(url);
    noteChanged(note.meta);
    toast(`Clipped “${note.meta.title}” to the Inbox`, undoCapture(note));
    return note;
  } catch (err) {
    if (!(err instanceof PdfAddress)) throw err;
    return (await import("../../sources/keep-pdf")).fetchPdf(err.url);
  }
}

/** Keeps the page or PDF at `url`, or its link when it will not come. */
export async function clipOrKeep(url: string): Promise<NoteFile | { path: string } | null> {
  const { client, create, toast } = useWorkspace.getState();
  if (!client) return null;
  try {
    return await clip(url.trim());
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    const kept = await create({ kind: "card", title: url.trim() }, false);
    toast(`Kept the link: the page could not be clipped (${why})`, kept ? undoCapture(kept) : undefined);
    return kept;
  }
}
