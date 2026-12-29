// The typing of one open page that is not in its file yet, kept on this
// computer (unsaved.ts) under the path the page has at that moment: a new page
// gets its path with its first save, and a page can be renamed or moved.

import { draftSpec } from "../drafts";
import { useWorkspace } from "../store";
import { showKeptWords } from "./kept-words";
import { mergeWords } from "./merge-words";
import { sessionsOn } from "./open-page";
import type { PageSession } from "./page-session";
import { keepBeside, keepUnsaved, setAside, type Unsaved } from "./unsaved";

/** What `page` has typed, as it is kept: `body` on the version `base`. */
function keptOf(page: PageSession, body: string, base: string): Unsaved {
  const retitled = page.typedTitle;
  const draft = draftSpec(page.path);
  const words = page.lostWords === null ? {} : { words: true };
  return { body, base, id: page.id, title: page.called, ...(retitled === null ? {} : { retitled }), ...(draft ? { draft } : {}), ...words, at: Date.now() };
}

/** Two panes' typing in one file as one, where both are on the same version of it (`text`) and in other words. */
function joined(text: string, mine: Unsaved, theirs: Unsaved): Unsaved | null {
  if (mine.words || theirs.words || mine.base !== theirs.base) return null;
  const body = mergeWords(text, mine.body, theirs.body);
  return body === null ? null : { ...theirs, ...mine, body };
}

/** Keeps what is typed in the file of `page`: its own typing and that of every other pane it is open in, so that one does not take the
 * place of the other. */
function keepAll(page: PageSession, own: Unsaved | null): void {
  let main = own;
  let text = page.savedText;
  const apart: Unsaved[] = [];
  for (const other of sessionsOn(page.path)) {
    if (other === page || other.atRisk === null) continue;
    const theirs = keptOf(other, other.atRisk, other.currentHash);
    if (main === null) {
      main = theirs;
      text = other.savedText;
      continue;
    }
    const both = joined(text, main, theirs);
    if (both) main = both;
    else apart.push(theirs);
  }
  keepBeside(page.path, apart);
  keepUnsaved(page.path, main);
}

/** How a page keeps its typing: called with what waits, on the version it was typed on, and with null once it is written. */
export function keepsTyping(session: () => PageSession): (body: string | null, base: string) => void {
  /** Where it was last kept. */
  let at: string | null = null;
  return (body, base) => {
    const page = session();
    const { path } = page;
    if (at !== null && at !== path) keepUnsaved(at, null);
    at = body === null ? null : path;
    keepAll(page, body === null ? null : keptOf(page, body, base));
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
