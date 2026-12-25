// A version of a deck that was kept, used again: as the deck itself, in one change that can be undone, or as a new deck beside it.

import { type Deck, DeckEngine, loadSlides } from "@kasten-slides/wasm";

import type { VaultClient } from "../../../lib/vault/types";
import type { UndoAction } from "../../workspace/undo";
import { useDecks } from "../store";
import { changeDeck } from "./change-deck";
import type { GivenVersion } from "./given";
import { trashing } from "./kept";

async function textOf(client: VaultClient, path: string, version: GivenVersion): Promise<string> {
  const text = await client.version(version.id, path);
  if (text === null) throw new Error("This version can no longer be read.");
  return text;
}

/** The deck as it was in the version, for looking at. */
export async function deckOfVersion(client: VaultClient, path: string, version: GivenVersion): Promise<Deck> {
  const [text] = await Promise.all([textOf(client, path, version), loadSlides()]);
  const engine = DeckEngine.open(text);
  try {
    return engine.deck;
  } finally {
    engine.dispose();
  }
}

/** Makes the deck what it was in the version, as one change. The version itself stays kept. */
export async function bringBack(client: VaultClient, path: string, version: GivenVersion): Promise<UndoAction> {
  const was = await deckOfVersion(client, path, version);
  const { undo } = await changeDeck(client, path, "bring a kept version back", () => ({ operations: [["replace_deck", { deck: was }]], value: null }));
  return undo;
}

/** A new deck with the slides of the version, in the project of the deck. */
export async function newDeckFromVersion(client: VaultClient, path: string, version: GivenVersion): Promise<{ path: string; title: string; undo: UndoAction }> {
  const [text, decks] = await Promise.all([textOf(client, path, version), client.decks(), loadSlides()]);
  const info = decks.find((deck) => deck.path === path);
  const title = `${info?.title ?? "Deck"}, ${version.name.charAt(0).toLowerCase()}${version.name.slice(1)}`.replace(/[[\]|\s]+/g, " ");
  const engine = DeckEngine.fromTemplate(text, title, true);
  let made: string;
  try {
    made = engine.save();
  } finally {
    engine.dispose();
  }
  const at = await client.createDeck(title, info?.project ?? null, made);
  void useDecks.getState().load();
  return { path: at, title, undo: trashing(client, at, made) };
}
