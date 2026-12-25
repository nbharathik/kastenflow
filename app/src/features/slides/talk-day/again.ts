// A talk given again: a copy of its deck for another day and other people. The deck that was given stays as it is, and both name the deck the
// talk was given from first, so that they can be shown together.

import { DeckEngine, loadSlides, type TalkDay } from "@kasten-slides/wasm";

import type { DeckInfo, VaultClient } from "../../../lib/vault/types";
import { flushPath } from "../../workspace/page/open-page";
import { deckFilesChanged } from "../events";
import { learnTalk } from "./facts";
import { keepTalkMinutes } from "./open-deck";

/** Makes the copy and answers its path. It keeps the talk's name; its day tells it from the one before. */
export async function giveAgain(client: VaultClient, deck: Pick<DeckInfo, "path" | "title" | "project">, talk: TalkDay): Promise<string> {
  await flushPath(deck.path);
  const [file] = await Promise.all([client.deck(deck.path), loadSlides()]);
  const old = DeckEngine.open(file.text);
  let first: string;
  try {
    first = old.deck.present.talkDay?.first ?? old.deck.id;
  } finally {
    old.dispose();
  }
  const copy = DeckEngine.fromTemplate(file.text, deck.title, true);
  try {
    copy.apply("set_present", { talkDay: { ...talk, first } });
    const text = copy.save();
    // The scripts saved beside the deck are copied too: its slides carry their marks.
    const path = await client.createDeck(deck.title, deck.project ?? null, text, deck.path);
    if (talk.minutes) keepTalkMinutes(copy.deck.id, talk.minutes);
    learnTalk(client.label, path, text);
    deckFilesChanged([path]);
    return path;
  } finally {
    copy.dispose();
  }
}
