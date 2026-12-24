// Where the caret is, for keys and typing rules that mean something else in
// special places: a table's cell and a title hold text only, never other blocks.

import type { ResolvedPos } from "@milkdown/kit/prose/model";

import { isTitle } from "../blocks/titles";

/** The depth of the table around `$pos`, or 0. */
export function tableDepth($pos: ResolvedPos): number {
  for (let depth = $pos.depth; depth > 0; depth--) if ($pos.node(depth).type.name === "table") return depth;
  return 0;
}

/** Whether the text at `$pos` can only ever be text: a cell of a table, the title of a toggle or callout. */
export const isFixedText = ($pos: ResolvedPos): boolean => tableDepth($pos) > 0 || isTitle($pos.parent);
