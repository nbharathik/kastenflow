// The typing of one open page that is not in its file yet, kept on this
// computer (unsaved.ts) under the path the page has at that moment: a new page
// gets its path with its first save, and a page can be renamed or moved.

import { draftSpec } from "../drafts";
import { useWorkspace } from "../store";
import { showKeptWords } from "./kept-words";
import type { PageSession } from "./page-session";
import { keepUnsaved, setAside } from "./unsaved";

/** How a page keeps its typing: called with what waits, on the version it was typed on, and with null once it is written. */
export function keepsTyping(session: () => PageSession): (body: string | null, base: string) => void {
  /** Where it was last kept. */
  let at: string | null = null;
  return (body, base) => {
    const page = session();
    const { path } = page;
    if (at !== null && at !== path) keepUnsaved(at, null);
    at = body === null ? null : path;
    if (body === null) return keepUnsaved(path, null);
    const retitled = page.typedTitle;
    const draft = draftSpec(path);
    const words = page.lostWords === null ? {} : { words: true };
    keepUnsaved(path, { body, base, id: page.id, title: page.called, ...(retitled === null ? {} : { retitled }), ...(draft ? { draft } : {}), ...words, at: Date.now() });
  };
}

/** The page is left with words its editor could not turn into Markdown: they are set aside, out of the way of what is typed in it
 * next, and the person hears where they are. */
export function leaveWords(page: PageSession): void {
  const body = page.lostWords;
  if (body === null) return;
  const title = page.called.trim() || "Untitled";
  if (!setAside(page.path, { body, base: page.currentHash, id: page.id, title, words: true, at: Date.now() })) return;
  page.giveUpWords();
  const how = { failed: true, action: { label: "Look", run: showKeptWords } };
  useWorkspace.getState().toast(`“${title}” could not be saved as it was typed, so its words are kept on this computer`, how);
}
