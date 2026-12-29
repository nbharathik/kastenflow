// The things of the vault as Home names them by their path.

import { useMemo } from "react";

import { useBoards } from "../boards/store";
import { useDiagrams } from "../diagrams/store";
import { useDecks } from "../slides/store";
import { useWorkspace } from "../workspace/store";
import type { GoOnSources } from "./go-on/model";

export function useThings(): Omit<GoOnSources, "slideOf" | "pageOf"> {
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const diagrams = useDiagrams((s) => s.list);
  return useMemo(() => ({ notes, boards, decks, diagrams, pdfs: null }), [notes, boards, decks, diagrams]);
}
