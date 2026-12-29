// A page of notes from a PDF's highlights: under the PDF's own chapter
// headings, each with its comment and the way back. Asked for again, it adds
// only the ones the page does not have yet.

import type { SourceChapter } from "../../lib/vault/types";
import { undoCommitted } from "../workspace/undo";
import { useWorkspace } from "../workspace/store";
import { count } from "./highlights/cover";
import { useSources } from "./store";

/** The chapters of the PDF's outline; none when it has no outline or cannot be read, and then the page has no headings. */
async function chaptersOf(path: string): Promise<SourceChapter[]> {
  const { client } = useWorkspace.getState();
  if (!client) return [];
  try {
    const [{ openPdf }, { readOutline }, bytes] = await Promise.all([import("./pdf/load"), import("./reader/pdf-text"), client.readSource(path)]);
    const doc = await openPdf(bytes, { path });
    try {
      return await readOutline(doc);
    } finally {
      void doc.loadingTask.destroy();
    }
  } catch {
    return [];
  }
}

/** Makes or fills up the notes page of the PDF at `path`, and shows it beside. */
export async function makeNotes(path: string): Promise<void> {
  const made = await useSources.getState().notesPage(path, await chaptersOf(path));
  if (!made) return;
  const { meta } = made.note;
  const window = useWorkspace.getState();
  window.noteChanged(meta);
  // An open notes page shows what was added.
  if (made.added > 0 && !made.created) (await import("../workspace/page/open-page")).reloadOpenPage(meta.path);
  window.go({ view: "page", path: meta.path }, "right");
  if (made.added === 0 && !made.created) return window.toast("Nothing new to add");
  const undo = undoCommitted(made.commit, {
    then: async () => {
      // A page made just now goes again, and so does its tab.
      if (made.created) (await import("./source-actions")).closeTabs(meta.path);
      await (await import("../workspace/reload")).reloadLists();
      if (!made.created) (await import("../workspace/page/open-page")).reloadOpenPage(meta.path);
    },
  });
  window.toast(made.created ? `Made “${meta.title}” with ${count(made.added, "highlight")}` : `Added ${count(made.added, "highlight")}`, undo);
}
