// A deck in memory, for looking at it and for making files of it: nothing done with it here is written to its file. Loaded when first wanted,
// as it brings the editor with it.

import { EditorSession, type SlidesHost } from "@kasten-slides/react";
import { type Deck, DeckEngine, loadSlides, setReferences } from "@kasten-slides/wasm";

import type { VaultClient } from "../../../lib/vault/types";
import { kastenHost } from "../kasten-host";

export { aboutHowLong, beforeOf, keepTalkMinutes, lastRunFor, revisionOf, rowsOf } from "../../../../../packages/slides-react/src/talk-check.ts";

/** Opens the deck as its file has it now. The one who asks ends the session with `dispose`. */
export async function openDeck(client: VaultClient, path: string): Promise<EditorSession> {
  const [file] = await Promise.all([
    client.deck(path),
    loadSlides(),
    // Citations are written from the vault's bibliography, and are as long as it makes them.
    client.references().then(setReferences, () => {
      // Without it a citation shows its key, as in the editor.
    }),
  ]);
  const host: SlidesHost = { ...kastenHost(client, path, file.hash, () => {}), save: async () => ({ status: "saved" }) };
  return new EditorSession(DeckEngine.open(file.text), host);
}

/** What the deck is, apart from the day of its talk: the same for the same slides. It tells whether a file made of it is still the deck. */
export async function markOf(deck: Deck): Promise<string> {
  const { talkDay: _, ...present } = deck.present;
  const bytes = new TextEncoder().encode(JSON.stringify({ ...deck, present }));
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return [...hash.slice(0, 8)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
