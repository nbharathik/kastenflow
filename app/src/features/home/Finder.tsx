// Looks for what the vault has under the words at the top of Home, and tells
// the line. It draws nothing itself.

import { useDeferredValue, useEffect, useLayoutEffect, useMemo } from "react";

import { useBoards } from "../boards/store";
import { useDecks } from "../slides/store";
import { useDiagrams } from "../diagrams/store";
import { useSources } from "../sources/store";
import { useWorkspace } from "../workspace/store";
import { findThings, type Found } from "./find";

export function Finder({ text, onFound }: { text: string; onFound(found: readonly Found[]): void }) {
  // Behind the typing: a letter never waits for ten thousand titles.
  const words = useDeferredValue(text);
  const notes = useWorkspace((s) => s.notes);
  const recent = useWorkspace((s) => s.recent);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const diagrams = useDiagrams((s) => s.list);
  const pdfs = useSources((s) => s.list);
  useEffect(() => {
    if (useWorkspace.getState().ready && useSources.getState().list === null) void useSources.getState().loadList();
  }, []);
  const found = useMemo(() => findThings(words, { notes, boards, decks, diagrams, pdfs, recent }), [words, notes, boards, decks, diagrams, pdfs, recent]);
  useLayoutEffect(() => {
    onFound(found);
    // Another word is looked for anew: nothing of this one stays.
    return () => onFound([]);
  }, [found, onFound]);
  return null;
}
