// Crash recovery: keeping the unsaved edits of the deck in the journal while there are some, finding them again when the deck is opened,
// and bringing them back through the engine's own operations. Nothing here touches the deck's file or the vault.

import type { Deck } from "@kasten-slides/wasm";

import { readDeck } from "../dialogs/import-layouts.ts";
import type { SlidesHost } from "../host.ts";
import type { EditorSession } from "../session/session.ts";
import { type JournalEntry, type RecoveryJournal, hashText, indexedDbJournal } from "./journal.ts";

/** How long the editor waits after a change before the journal is written. */
export const JOURNAL_DELAY = 400;

/** What was found in the journal on opening: the edits, and whether the file has changed since they were made. */
export interface Offer {
  entry: JournalEntry;
  fileChanged: boolean;
  /** Where the journal has it: under the deck's own key, or among what was left for later. */
  key: string;
}

/** The journal a host uses: its own, else the page's IndexedDB, else none. */
export function journalOf(host: Pick<SlidesHost, "recovery">): RecoveryJournal | null {
  return host.recovery ?? indexedDbJournal();
}

/** What names this deck in the journal: where the host keeps it, else its id. */
export function keyOf(session: EditorSession): string {
  return session.host.deckPath ?? session.deck.id;
}

/** Where edits wait that the person did not want to decide on yet: out of the way of what is typed next, and offered again. */
const laterKey = (key: string): string => `${key}\u0000later`;

/**
 * Looks in the journal for edits that were never saved, the newest first and then those left for later. What it holds is newer than the file by construction: the journal is emptied when a
 * save succeeds, so an entry that is left is a change the file never got. An entry equal to the deck as opened, or one that cannot be read, is not offered.
 */
export async function detect(session: EditorSession, journal: RecoveryJournal): Promise<Offer | null> {
  const key = keyOf(session);
  return (await detectAt(session, journal, key)) ?? (session.ended ? null : detectAt(session, journal, laterKey(key)));
}

async function detectAt(session: EditorSession, journal: RecoveryJournal, key: string): Promise<Offer | null> {
  const entry = await journal.read(key).catch(() => null);
  // The deck may have been closed while the journal was read: there is nothing left to compare with, and the entry waits for the next opening.
  if (!entry || session.ended) return null;
  const current = session.core.save();
  if (entry.text === current) {
    await journal.clear(key).catch(() => undefined);
    return null;
  }
  try {
    readDeck(entry.text);
  } catch {
    await journal.keepAside(key).catch(() => undefined);
    return null;
  }
  return { entry, fileChanged: entry.base !== hashText(current), key };
}

/** Writes the deck to the journal while it has unsaved edits, and empties the journal when it is saved. Answers how to stop: what is still waiting to be written is written then. */
export function follow(session: EditorSession, journal: RecoveryJournal, delay: number = JOURNAL_DELAY): () => void {
  const key = keyOf(session);
  let base = hashText(session.core.save());
  /** The deck that `base` names: another one that counts as saved is what the file holds now (an edit that was saved, a change taken in from outside). */
  let saved = session.state.deck;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let dirty = false;
  let last = "";

  const write = (): void => {
    timer = undefined;
    const text = session.core.save();
    if (text === last) return;
    last = text;
    void journal.write(key, { text, time: Date.now(), base }).catch(() => undefined);
  };
  const check = (): void => {
    clearTimeout(timer);
    timer = undefined;
    if (session.state.saving.status === "saved") {
      if (saved !== session.state.deck) {
        saved = session.state.deck;
        base = hashText(session.core.save());
      }
      if (!dirty) return;
      dirty = false;
      last = "";
      void journal.clear(key).catch(() => undefined);
      return;
    }
    dirty = true;
    timer = setTimeout(write, delay);
  };
  const stop = session.subscribe(check);
  // Edits made before it was settled whether to recover others are unsaved ones too.
  if (session.state.saving.status !== "saved") check();
  return () => {
    stop();
    if (timer === undefined) return;
    clearTimeout(timer);
    write();
  };
}

const followed = new WeakSet<EditorSession>();

/**
 * Follows the session until it ends, once however often it is asked. It goes on while the editor's tab is hidden, and until the last save as the
 * deck is closed is done: a journal left behind by either would be offered later as edits that were never saved, though the file has newer ones.
 * What that last save could not write stays in the journal, for the next time the deck is opened, and the person is told.
 */
export function followToTheEnd(session: EditorSession, journal: RecoveryJournal): void {
  if (followed.has(session)) return;
  followed.add(session);
  const stop = follow(session, journal);
  session.onDispose(() => {
    stop();
    // Also when a changed file made the save go to a copy: all of it is there.
    if (!session.unsaved) return void journal.clear(keyOf(session)).catch(() => undefined);
    session.host.notify?.(`“${session.deck.title || "Untitled"}” could not be saved. Its last changes are kept on this computer: open it again to get them back.`, "failed");
  });
}

/** Brings the journal's edits back as the deck, as one step of undo that is saved like any change. Answers whether it worked. */
export function recover(session: EditorSession, offer: Offer, journal: RecoveryJournal): boolean {
  let deck: Deck;
  try {
    deck = readDeck(offer.entry.text);
  } catch {
    return false;
  }
  const done = session.run(() => session.core.apply("replace_deck", { deck }));
  if (!done) return false;
  // What was left for later is let go once it is in the file.
  void session.flush().then(() => {
    if (offer.key !== keyOf(session) && !session.unsaved) void journal.clear(offer.key).catch(() => undefined);
  });
  return true;
}

/** "Not now": the edits go where those of this session are not written over them, and are offered again the next time the deck is opened. */
export async function leaveForLater(session: EditorSession, offer: Offer, journal: RecoveryJournal): Promise<void> {
  const later = laterKey(keyOf(session));
  if (offer.key === later) return;
  // There first, and then gone from here: at no moment is it in neither place.
  await journal.keepAside(later);
  await journal.write(later, offer.entry);
  await journal.clear(offer.key);
}

/** Turns the recovery down. The edits are kept aside in the journal's own store (the last ones only), never in the vault, and are not offered again. */
export async function discard(offer: Offer, journal: RecoveryJournal): Promise<void> {
  await journal.keepAside(offer.key).catch(() => undefined);
}
