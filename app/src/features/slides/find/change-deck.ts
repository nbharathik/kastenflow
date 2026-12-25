// One change to a deck of the vault, made from outside its editor: through the editor's session when the deck is open in a tab, else on its
// file. Either way it is one step to take back, and a deck that changed meanwhile is never written over.

import { type Deck, DeckEngine, loadSlides } from "@kasten-slides/wasm";
import type { SlideOperations } from "@kasten-slides/react/slides-clip";

import type { VaultClient } from "../../../lib/vault/types";
import { saveDecksWasStale } from "../../../lib/vault/types";
import { flushPath } from "../../workspace/page/open-page";
import { NoLongerFits } from "../../workspace/take-back";
import type { UndoAction } from "../../workspace/undo";
import { useDecks } from "../store";
import { openDeck } from "./open-decks";

/** How often a file that changes under the change is read and changed afresh before giving up. */
const TRIES = 3;

export interface Changed<T> {
  value: T;
  undo: UndoAction;
}

/** What to do to the deck as it stands, and what to answer. */
export type Plan<T> = (deck: Deck) => { operations: SlideOperations; value: T };

const NOT_SAVED = "That deck is open and could not be saved. Settle that in its tab first.";
const CHANGED = "The deck changed since";

/** The deck as it is now, what is typed in an open editor included. */
export async function readDeckNow(client: VaultClient, path: string): Promise<Deck> {
  await flushPath(path);
  const session = openDeck(path);
  if (session) return session.deck;
  const [file] = await Promise.all([client.deck(path), loadSlides()]);
  const engine = DeckEngine.open(file.text);
  try {
    return engine.deck;
  } finally {
    engine.dispose();
  }
}

/** Writes `text` over the file as it was when it had `hash`; false when it changed since, and then nothing is written. */
async function write(client: VaultClient, path: string, text: string, hash: string, message: string): Promise<boolean> {
  try {
    await client.saveDecks({ message, edits: [{ path, baseHash: hash, text }] });
    return true;
  } catch (error) {
    if (saveDecksWasStale(error)) return false;
    throw error;
  }
}

/** Puts the deck back to `before`, when it still is `after`. */
async function putBack(client: VaultClient, path: string, before: string, after: string, message: string): Promise<true> {
  await flushPath(path);
  const session = openDeck(path);
  if (session) {
    if (session.core.save() !== after) throw new NoLongerFits(CHANGED);
    session.takeBack();
    if (session.core.save() === before) {
      await session.flush();
      return true;
    }
    // The last step was another one (the deck was closed and opened since, or changed there and back): the file is put back instead.
    if (session.core.save() !== after) session.redo();
    await session.flush();
  }
  const file = await client.deck(path);
  if (file.text !== after || !(await write(client, path, before, file.hash, message))) throw new NoLongerFits(CHANGED);
  session?.adopt(before);
  void useDecks.getState().load();
  return true;
}

/** Whether the deck still holds `text`, an open editor's own words counted. */
async function holds(client: VaultClient, path: string, text: string): Promise<boolean> {
  const session = openDeck(path);
  if (session) return session.core.save() === text;
  return (await client.deck(path).catch(() => null))?.text === text;
}

/** Makes `plan`'s change to the deck at `path` as one change that `undo` takes back. `message` says it in the history of the file. */
export async function changeDeck<T>(client: VaultClient, path: string, message: string, plan: Plan<T>): Promise<Changed<T>> {
  await Promise.all([flushPath(path), loadSlides()]);
  const undoOf = (before: string, after: string): UndoAction => ({
    run: () => putBack(client, path, before, after, `deck: undo: ${message}`.slice(0, 200)),
    fits: () => holds(client, path, after),
  });
  const session = openDeck(path);
  if (session) {
    if (session.state.saving.status !== "saved") throw new Error(NOT_SAVED);
    const before = session.core.save();
    const { operations, value } = plan(session.deck);
    session.core.applyBatch(operations);
    const after = session.core.save();
    await session.flush();
    if (session.unsaved) throw new Error("The change is in the open deck, but the deck could not be saved yet. Settle that in its tab.");
    void useDecks.getState().load();
    return { value, undo: undoOf(before, after) };
  }
  for (let tries = 0; tries < TRIES; tries++) {
    const file = await client.deck(path);
    const engine = DeckEngine.open(file.text);
    try {
      const { operations, value } = plan(engine.deck);
      engine.applyBatch(operations);
      const after = engine.save();
      if (await write(client, path, after, file.hash, `deck: ${message}`.slice(0, 200))) {
        void useDecks.getState().load();
        return { value, undo: undoOf(file.text, after) };
      }
    } finally {
      engine.dispose();
    }
  }
  throw new Error("The deck keeps changing somewhere else. Try again in a moment.");
}
