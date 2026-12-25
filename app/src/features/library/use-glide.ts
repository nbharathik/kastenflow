// The Library's cards and rows glide to their places when they are sorted,
// grouped, filtered, folded or gone (ui/RowList.tsx). Not for the cards added
// at the end as the reader asks for more.

import { useNow } from "../../lib/flip";
import type { Row } from "./filters";

/** Whether the only change since the last drawing is more cards at the end. */
export function useOnlyMore(rows: readonly Row[]): boolean {
  const was = useNow(rows);
  return was !== rows && rows.length > was.length && was.every((row, i) => row.path === rows[i]!.path);
}
