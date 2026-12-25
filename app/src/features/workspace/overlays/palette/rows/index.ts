// What the box of Ctrl+K lists for what is typed, in groups. Pure but for the
// commands there are and the person's keys, and quick enough for every key.

import type { PaletteGroup } from "../types";
import { emptyGroups } from "./empty";
import type { PaletteInput } from "./input";
import { meaningGroup } from "./more";
import { prefixOf } from "./prefixes";
import { typedGroups } from "./typed";

export type { PaletteInput, PaletteList, PaletteOptions } from "./input";
export { keepSearch, recentSearches } from "./searches";

export function paletteGroups(input: PaletteInput): PaletteGroup[] {
  const q = input.query.trim();
  if (input.meaning && input.meaning.query === q) return [meaningGroup(input.meaning)];
  const prefix = prefixOf(q);
  const groups = prefix ? prefix.mode.groups(input, prefix.rest) : q ? typedGroups(input, q) : emptyGroups(input);
  return groups.filter((g) => g.rows.length > 0);
}
