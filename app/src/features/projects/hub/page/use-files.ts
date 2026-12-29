// The vault's whiteboards, decks and diagrams, as things a project holds.

import { useMemo } from "react";

import { useBoards } from "../../../boards/store";
import { useDiagrams } from "../../../diagrams/store";
import { useDecks } from "../../../slides/store";
import type { RecentThing } from "./item";

interface FileInfo {
  path: string;
  title: string;
  modified: number;
}

const things = (files: readonly FileInfo[] | null, kind: string): RecentThing[] => (files ?? []).map((f) => ({ path: f.path, title: f.title, kind, icon: null, modified: f.modified }));

export function useFiles(): readonly RecentThing[] {
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const diagrams = useDiagrams((s) => s.list);
  return useMemo(() => [...things(boards, "board"), ...things(decks, "deck"), ...things(diagrams, "diagram")], [boards, decks, diagrams]);
}
