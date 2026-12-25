// The Library's cards and rows glide to their places when they are sorted,
// grouped, filtered or gone. Not for a fold, where what is under it slides by
// itself (lib/fold-glide.ts), nor for the cards added at the end as the
// reader scrolls to them.

import { type RefObject } from "react";

import { useFlip, useNow } from "../../lib/flip";
import type { Row } from "./filters";
import type { Group } from "./groups";

export function useGlide(list: RefObject<HTMLElement | null>, rows: readonly Row[], groups: readonly Group[]): void {
  const folded = groups.map((g) => `${g.folded}`).join();
  const was = useNow({ rows, folded });
  const grew = was.rows !== rows && rows.length > was.rows.length && was.rows.every((row, i) => row.path === rows[i]!.path);
  useFlip(list, rows, grew || (was.folded !== folded && was.folded.split(",").length === groups.length));
}
