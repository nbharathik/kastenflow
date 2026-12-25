// The box's hits on whiteboards and in diagrams: a sticky, a section or a
// box by its words. Opening one goes to that very thing on its board.

import { useEffect, useState } from "react";

import type { ThingHit, VaultClient } from "../../../../../lib/vault/types";
import { lineIcon } from "../../../../../ui/glyph";
import { readable } from "../../../names";
import { requestBoardNode } from "../../../place-requests";
import { useWorkspace } from "../../../store";
import type { PaletteRow } from "../types";
import { marksIn } from "./marks";
import { prefixOf } from "./prefixes";

const NOTHING: readonly ThingHit[] = [];
/** So the boards are not looked at for each key of a word typed fast. */
const WAIT_MS = 120;
const ASKED = 6;

/** What is on boards and in diagrams that says `query`. The last answer stays while the next is looked for. */
export function useThings(client: VaultClient | null, query: string): readonly ThingHit[] {
  const [found, setFound] = useState(NOTHING);
  useEffect(() => {
    if (!client || query.length < 2 || prefixOf(query)) return setFound(NOTHING);
    let live = true;
    const timer = setTimeout(() => {
      client.searchThings(query, ASKED).then(
        (hits) => live && setFound(hits),
        // The pages are found all the same.
        () => live && setFound(NOTHING),
      );
    }, WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [client, query]);
  return found;
}

const KINDS = { board: "Whiteboard", diagram: "Diagram" } as const;

/** Their rows. A board or a diagram itself is found by its title, among the places to go. */
export function thingRows(things: readonly ThingHit[], q: string): PaletteRow[] {
  return things.flatMap((t, i) => {
    if (!t.node) return [];
    const label = readable(t.snippet);
    return {
      key: `thing:${t.path}:${t.node}:${i}`,
      icon: lineIcon(t.kind),
      label,
      marks: marksIn(label, q),
      detail: `${KINDS[t.kind]} · ${t.title}`,
      run: (how) => {
        if (t.kind === "board" && t.node) requestBoardNode(t.path, t.node);
        useWorkspace.getState().openPath(t.path, how);
      },
    } satisfies PaletteRow;
  });
}
