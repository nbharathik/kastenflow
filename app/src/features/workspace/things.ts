// What is on whiteboards and in diagrams that says some words: for Ctrl+K,
// Search and All notes. Opening one goes to the very thing.

import { useEffect, useState } from "react";

import type { ThingHit, VaultClient } from "../../lib/vault/types";
import { requestBoardNode, requestDiagramPlace } from "./place-requests";
import { useWorkspace, type OpenHow } from "./store";

const NOTHING: readonly ThingHit[] = [];
/** So the boards are not looked at for each key of a word typed fast. */
const WAIT_MS = 120;
/** Fewer letters stand in nearly everything. */
const SHORTEST = 2;

/** The hits for `query`, at most `limit`; the last answer stays while the next is looked for, which `waiting` says. */
export function useThings(client: VaultClient | null, query: string, limit: number): { hits: readonly ThingHit[]; waiting: boolean } {
  const [found, setFound] = useState<{ query: string; hits: readonly ThingHit[] }>({ query: "", hits: NOTHING });
  const asked = client && query.length >= SHORTEST ? query : "";
  useEffect(() => {
    if (!client || asked === "") return setFound({ query: "", hits: NOTHING });
    let live = true;
    const timer = setTimeout(() => {
      client.searchThings(asked, limit).then(
        (hits) => live && setFound({ query: asked, hits }),
        // The pages are found all the same.
        () => live && setFound({ query: asked, hits: NOTHING }),
      );
    }, WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, asked, limit]);
  return { hits: asked === "" ? NOTHING : found.hits, waiting: found.query !== asked };
}

/** What a hit is on. */
export const ON = { board: "Whiteboard", diagram: "Diagram" } as const;

export function openThing(thing: ThingHit, how: OpenHow): void {
  if (thing.kind === "board" && thing.node) requestBoardNode(thing.path, thing.node);
  if (thing.place) requestDiagramPlace(thing.path, thing.place);
  useWorkspace.getState().openPath(thing.path, how);
}
