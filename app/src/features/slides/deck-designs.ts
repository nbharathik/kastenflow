// Which design each deck is in. The list of decks does not say, so the files are read: only once somebody wants to filter by it, one after
// the other with a breath between them, and each file once for as long as it does not change.

import { useEffect, useState } from "react";

import type { DeckInfo, VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";

/** The names read, by path, for each vault. A deck that cannot be read has none, which is remembered too. */
const known = new WeakMap<VaultClient, Map<string, { modified: number; name: string | null }>>();
/** The page hears of the names in handfuls. */
const AT_ONCE = 12;

const ofVault = (client: VaultClient) => {
  let names = known.get(client);
  if (!names) known.set(client, (names = new Map()));
  return names;
};

function nameIn(text: string): string | null {
  try {
    const name = (JSON.parse(text) as { theme?: { name?: unknown } } | null)?.theme?.name;
    return typeof name === "string" && name.trim() ? name : null;
  } catch {
    return null;
  }
}

export interface DeckDesigns {
  names: ReadonlyMap<string, string>;
  /** Every deck was looked at. */
  read: boolean;
}

function lookUp(client: VaultClient | null, list: readonly DeckInfo[]): DeckDesigns {
  const all = client ? ofVault(client) : null;
  const names = new Map<string, string>();
  let read = true;
  for (const { path, modified, problem } of list) {
    const found = all?.get(path);
    if (found?.name) names.set(path, found.name);
    if (!problem && found?.modified !== modified) read = false;
  }
  return { names, read };
}

/** The design of each deck in `list`, read once it is `wanted`. A deck that changed keeps the name it had until it was read again. */
export function useDeckDesigns(list: readonly DeckInfo[], wanted: boolean): DeckDesigns {
  const client = useWorkspace((s) => s.client);
  const [found, setFound] = useState(() => ({ client, list, designs: lookUp(client, list) }));
  const now = found.client === client && found.list === list ? found : { client, list, designs: lookUp(client, list) };
  if (now !== found) setFound(now);
  useEffect(() => {
    if (!wanted || !client) return;
    const names = ofVault(client);
    const left = list.filter((deck) => !deck.problem && names.get(deck.path)?.modified !== deck.modified);
    if (left.length === 0) return;
    let live = true;
    const tell = () => live && setFound({ client, list, designs: lookUp(client, list) });
    void (async () => {
      for (const [i, { path, modified }] of left.entries()) {
        const name = await client.deck(path).then(
          ({ text }) => nameIn(text),
          // Gone meanwhile, or not to be read: it is in no design.
          () => null,
        );
        names.set(path, { modified, name });
        if ((i + 1) % AT_ONCE === 0) tell();
        await new Promise((resolve) => setTimeout(resolve));
        if (!live) return;
      }
      tell();
    })();
    return () => {
      live = false;
    };
  }, [client, list, wanted]);
  return now.designs;
}
