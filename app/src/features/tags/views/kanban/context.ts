// What a column and its cards need of the board around them. One stable object
// through context, so memoised columns and cards redraw only when their own
// notes do.

import { createContext, useContext } from "react";

import type { ListKeys } from "../../../../ui/useListKeys";
import type { RowApi } from "../list/use-page-list";
import type { CardDrag } from "./use-drag";

export interface BoardShared extends CardDrag {
  keys: ListKeys;
  /** What the buttons on a card do. */
  api: RowApi;
  /** Whether cards are being put in place by hand just now: then nothing glides by itself. */
  still(): boolean;
}

export const BoardContext = createContext<BoardShared | null>(null);

export function useBoard(): BoardShared {
  const shared = useContext(BoardContext);
  if (!shared) throw new Error("Kanban columns and cards need the board around them");
  return shared;
}
