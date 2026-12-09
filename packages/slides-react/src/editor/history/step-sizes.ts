// How many slides each of the newest versions changed, worked out only for the versions that are listed and one after the other,
// so opening the history reads a few files and never all of them. What was worked out is kept for as long as the dialog is open: a
// version never changes once it is saved, so naming a version (which lists them again) reads and parses nothing more.

import type { Deck } from "@kasten-slides/wasm";
import { useEffect, useRef, useState } from "react";

import { readDeck } from "../dialogs/import-layouts.ts";
import { type StepSize, stepSize } from "./describe.ts";
import type { DeckHistoryHost, DeckVersion } from "./history-host.ts";

/** How many of the newest versions get their size. */
export const SIZED = 12;

/** The size of each of the newest versions against the one before it, as they come in. */
export function useStepSizes(history: DeckHistoryHost | undefined, versions: readonly DeckVersion[] | null): ReadonlyMap<string, StepSize> {
  const [sizes, setSizes] = useState<ReadonlyMap<string, StepSize>>(() => new Map());
  // The parsed versions and the sizes worked out, for this history. A size is of a version against the one before it.
  const kept = useRef<{ history: DeckHistoryHost | undefined; decks: Map<string, Deck | null>; sizes: Map<string, StepSize> }>({ history, decks: new Map(), sizes: new Map() });
  useEffect(() => {
    if (!history || !versions) return;
    if (kept.current.history !== history) kept.current = { history, decks: new Map(), sizes: new Map() };
    const { decks, sizes: known } = kept.current;
    let live = true;
    const load = async (id: string): Promise<Deck | null> => {
      if (decks.has(id)) return decks.get(id) ?? null;
      let deck: Deck | null;
      try {
        const text = await history.read(id);
        deck = text === undefined ? null : readDeck(text);
      } catch {
        deck = null;
      }
      decks.set(id, deck);
      return deck;
    };
    void (async () => {
      const listed = versions.slice(0, SIZED);
      let added = false;
      for (const [i, version] of listed.entries()) {
        // A name, a first version, an import and a restore say what they were; there is nothing to count.
        if (version.what !== undefined && version.what !== "edit") continue;
        const previous = versions[i + 1];
        const key = `${version.id}|${previous?.id ?? ""}`;
        if (known.has(key)) continue;
        const after = await load(version.id);
        if (!live || !after) continue;
        const before = previous ? await load(previous.id) : null;
        if (!live || (previous && !before)) continue;
        known.set(key, stepSize(before, after));
        added = true;
      }
      // One update for the lot: the list is drawn again once, not once per version.
      if (!live || (!added && known.size === 0)) return;
      const shown = new Map<string, StepSize>();
      for (const [i, version] of listed.entries()) {
        const size = known.get(`${version.id}|${versions[i + 1]?.id ?? ""}`);
        if (size) shown.set(version.id, size);
      }
      setSizes(shown);
    })();
    return () => {
      live = false;
    };
  }, [history, versions]);
  return sizes;
}
