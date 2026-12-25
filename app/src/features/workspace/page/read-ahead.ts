// Pages read a moment before they are asked for: the row under the pointer,
// the next and the previous one in a peek. Reading only, and dropped when not
// used within a few seconds. The page that takes one looks at its file again
// once it is open (use-note-session.ts), so an old text never stays.

import type { NoteFile, VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../store";
import { noteAt } from "../tree";
import { pageFor } from "./open-page";

interface Ahead {
  client: VaultClient;
  note: Promise<NoteFile>;
  at: number;
}

const FRESH_MS = 10_000;
const MOST = 12;
const ready = new Map<string, Ahead>();

/** Reads the page at `path` ahead, unless it is open or was just read. */
export function readAhead(path: string): Promise<unknown> | null {
  const { client, notes } = useWorkspace.getState();
  const now = performance.now();
  for (const [key, ahead] of ready) if (now - ahead.at > FRESH_MS || ahead.client !== client) ready.delete(key);
  if (!client || ready.has(path) || !noteAt(notes, path) || pageFor(path)) return null;
  const note = client.read(path);
  ready.set(path, { client, note, at: now });
  if (ready.size > MOST) ready.delete(ready.keys().next().value!);
  // Whoever opens the page reads it again then, and says what is wrong.
  note.catch(() => ready.delete(path));
  return note;
}

/** The page at `path` as it was read ahead, once; null when it was not, or when it changed since. */
export function takeAhead(client: VaultClient, path: string): Promise<NoteFile | null> | null {
  const ahead = ready.get(path);
  ready.delete(path);
  if (!ahead || ahead.client !== client || performance.now() - ahead.at > FRESH_MS) return null;
  return ahead.note.then(
    (note) => {
      const listed = noteAt(useWorkspace.getState().notes, path);
      return listed && listed.modified <= note.meta.modified ? note : null;
    },
    () => null,
  );
}
