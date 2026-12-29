// Making the decks of files that were looked at first, one after the other: one that fails does not hold up the others, and one notice says
// what was made, with one Undo for all of it.

import type { VaultClient } from "../../lib/vault/types";
import { flushPath } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { insist, undoMany } from "../workspace/undo-many";
import type { Done } from "./deck-bulk";
import type { ReadDeck } from "./read-files";
import { useDecks } from "./store";

interface Made {
  title: string;
  path: string;
  /** What its file was as it was made: a deck worked on since is not taken back. */
  hash: string;
}

/** Thrown by a `step` to stop: what was made by then stays, and is told. */
export class Stopped extends Error {}

/** Makes the decks in `project` (the library when null). `step` hears which one it is at, from 0, and how far that one is. */
export async function makeDecks(client: VaultClient, decks: readonly ReadDeck[], project: string | null, step: (at: number, part: number) => void = () => {}): Promise<Done & { paths: string[] }> {
  const made: Made[] = [];
  const left: string[] = [];
  let why = "";
  for (const [at, deck] of decks.entries()) {
    try {
      step(at, 0);
      const path = await deck.keep(client, project, (part) => step(at, part));
      made.push({ title: deck.title, path, hash: (await client.deck(path)).hash });
    } catch (error) {
      if (error instanceof Stopped) break;
      left.push(deck.title);
      why ||= error instanceof Error ? error.message : String(error);
    }
  }
  await useDecks.getState().load();
  const rest = left.length > 0 ? `; ${left.map((title) => `“${title}”`).join(", ")} could not be made: ${why}` : "";
  if (made.length === 0) return { text: left.length > 0 ? `Nothing was made${rest}` : "Stopped before a deck was made", failed: left.length > 0, paths: [] };
  return {
    text: `Made ${made.length === 1 ? `“${made[0]!.title}”` : `${made.length.toLocaleString()} decks`}${rest}`,
    paths: made.map(({ path }) => path),
    undo: undoMany(made, {
      name: ({ title }) => title,
      back: async ({ path, hash }) => {
        await flushPath(path);
        const there = (await client.decks()).some((deck) => deck.path === path);
        if (!there || (await client.deck(path)).hash !== hash) return false;
        return insist((say) => useWorkspace.getState().trash(path, true, say));
      },
      did: "taken back",
      gone: "was changed or moved since",
    }),
  };
}
