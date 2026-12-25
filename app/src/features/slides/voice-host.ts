import type { SlidesHost } from "@kasten-slides/react";
import { type VoiceTakes, endingOf, soundType } from "@kasten-slides/react/voice";

import type { DeckVoice } from "../../lib/vault/deck-types";
import type { VaultClient } from "../../lib/vault/types";

const takesOf = (voice: DeckVoice): VoiceTakes => Object.fromEntries(Object.entries(voice.slides).map(([id, { ms, clicks }]) => [id, { ms, ...(clicks ? { clicks } : {}) }]));

/** What a person says on their slides, in the vault: one sound for each slide beside a small list of them. */
export function voiceHost(client: VaultClient): Pick<SlidesHost, "voice"> {
  const { voice: list, voiceSound: sound, saveVoice: save, removeVoice: remove } = client;
  if (!list || !sound || !save || !remove) return {};
  return {
    voice: {
      list: async (deck) => takesOf(await list.call(client, deck)),
      async sound(deck, slide) {
        const bytes = await sound.call(client, deck, slide);
        return new Blob([bytes as BlobPart], { type: soundType(bytes) });
      },
      async save(deck, slide, recorded, { ms, clicks = [] }) {
        const bytes = new Uint8Array(await recorded.arrayBuffer());
        // A browser says what it made in the type; a file from the disk is known by its bytes.
        const kind = endingOf(recorded.type.startsWith("audio/") ? recorded.type : soundType(bytes));
        return takesOf(await save.call(client, { deck, slide, kind, ms, clicks }, bytes));
      },
      remove: async (deck, slide) => takesOf(await remove.call(client, deck, slide)),
    },
  };
}
