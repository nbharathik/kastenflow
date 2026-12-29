// The box's hits on whiteboards and in diagrams: a sticky, a section or a
// box by its words. Opening one goes to that very thing on its board.

import type { ThingHit } from "../../../../../lib/vault/types";
import { lineIcon } from "../../../../../ui/glyph";
import { readable } from "../../../names";
import { ON, openThing } from "../../../things";
import type { PaletteRow } from "../types";
import { marksIn } from "./marks";

/** How many are asked for: the box is short. */
export const THINGS_ASKED = 6;

/** Their rows. A board or a diagram itself is found by its title, among the places to go. */
export function thingRows(things: readonly ThingHit[], q: string): PaletteRow[] {
  return things.flatMap((t, i) => {
    if (!t.node) return [];
    const label = readable(t.snippet, true);
    return {
      key: `thing:${t.path}:${t.node}:${i}`,
      icon: lineIcon(t.kind),
      label,
      marks: marksIn(label, q),
      detail: `${ON[t.kind]} · ${t.title}`,
      run: (how) => openThing(t, how),
    } satisfies PaletteRow;
  });
}
