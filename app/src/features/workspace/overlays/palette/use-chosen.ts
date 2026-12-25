// Which row Enter would open. It is kept by the row's key, not its number:
// what is found late may stand above it and never takes its place.

import { useMemo, useState } from "react";

import type { PaletteGroup, PaletteRow } from "./types";

/** The row chosen before anyone chooses: the page before this one while the box is empty, else the first. */
export function firstRow(groups: readonly PaletteGroup[], query: string): number {
  if (query.trim()) return 0;
  let index = 0;
  for (const group of groups) {
    if (group.id === "recent" && group.rows.length > 0) return index;
    index += group.rows.length;
  }
  return 0;
}

export interface Chosen {
  rows: PaletteRow[];
  at: number;
  /** Chosen by a person, with a key or the mouse. */
  moved: boolean;
  /** Nobody chose it and nothing better is there yet: one of the rows at the end that make something of the words. */
  last: boolean;
  choose(index: number): void;
}

export function useChosen(groups: readonly PaletteGroup[], query: string): Chosen {
  const rows = useMemo(() => groups.flatMap((g) => g.rows), [groups]);
  const [kept, setKept] = useState<{ query: string; key: string | null; moved: boolean }>({ query, key: null, moved: false });
  const isLast = (index: number) => index >= rows.length - (groups.find((g) => g.id === "more")?.rows.length ?? 0);
  const same = kept.query === query;
  const found = same && kept.key !== null ? rows.findIndex((r) => r.key === kept.key) : -1;
  // "New page" gives way to what is found after it, unless it was chosen.
  const at = found >= 0 && (kept.moved || !isLast(found)) ? found : firstRow(groups, query);
  const key = rows[at]?.key ?? null;
  if (!same || kept.key !== key) setKept({ query, key, moved: false });
  const moved = same && found >= 0 && kept.moved;
  return { rows, at, moved, last: !moved && isLast(at), choose: (index) => setKept({ query, key: rows[index]?.key ?? null, moved: true }) };
}
