// The typing of one open page that is not in its file yet, kept on this
// computer (unsaved.ts) under the path the page has at that moment: a new page
// gets its path with its first save, and a page can be renamed or moved.

import { draftSpec } from "../drafts";
import type { PageSession } from "./page-session";
import { keepUnsaved } from "./unsaved";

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
    keepUnsaved(path, { body, base, id: page.id, title: page.called, ...(retitled === null ? {} : { retitled }), ...(draft ? { draft } : {}), at: Date.now() });
  };
}
