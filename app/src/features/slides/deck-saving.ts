// The foot of the window says how the open pages stand; a deck is one of them, so what its own bar says and what the foot says are the same.

import type { EditorSession } from "@kasten-slides/react";

import { useShell } from "../../lib/store";
import type { SaveState } from "../workspace/page/page-session";
import { useDecks } from "./store";

/** A deck's saving in the words of the shell. A conflict is a deck that is not in its file, and stays so until the person chooses. */
const STATES: Record<EditorSession["state"]["saving"]["status"], SaveState> = { saved: "saved", unsaved: "edited", saving: "saving", error: "failed", conflict: "failed" };

/** Tells the shell how the deck's changes stand, now and whenever it changes. Answers a function that stops it, and with it says nothing more of the deck. */
export function showDeckSaving(path: string, session: Pick<EditorSession, "state" | "subscribe">): () => void {
  const { setSaveState } = useShell.getState();
  let named: string | undefined;
  let closed = false;
  const say = () => {
    const { saving, deck } = session.state;
    if (!closed) setSaveState(path, STATES[saving.status]);
    // A deck that is saved under another name has it on its tab and in the lists too.
    if (saving.status !== "saved" || deck.title === named) return;
    if (named !== undefined) void useDecks.getState().load();
    named = deck.title;
  };
  say();
  // Listened to until the session itself ends: a tab that closes writes its last words after this, and a name among them is for the lists too.
  session.subscribe(say);
  return () => {
    closed = true;
    setSaveState(path, "saved");
  };
}
