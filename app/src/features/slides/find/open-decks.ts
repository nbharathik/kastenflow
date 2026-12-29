// The editors open on decks in this window, so that a change made from elsewhere (slides copied into a deck) goes through the editor that has
// the deck open, as one of its steps of undo, and not past it into the file.

import type { EditorSession } from "@kasten-slides/react";

const open = new Map<string, EditorSession[]>();

/** Notes the editor's session on the deck at `path`; answers how to forget it. */
export function noteOpenDeck(path: string, session: EditorSession): () => void {
  open.set(path, [...(open.get(path) ?? []), session]);
  return () => {
    const left = (open.get(path) ?? []).filter((one) => one !== session);
    if (left.length > 0) open.set(path, left);
    else open.delete(path);
  };
}

/** The session of the editor last opened on the deck, if one is open. */
export const openDeck = (path: string): EditorSession | undefined => open.get(path)?.findLast((session) => !session.ended);
