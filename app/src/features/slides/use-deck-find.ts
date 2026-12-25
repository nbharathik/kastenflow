// What the Slides page is looking for: the words in its one field and the filters, and the decks they leave.

import { useDeferredValue, useMemo, useState } from "react";

import type { DeckInfo, NoteMeta } from "../../lib/vault/types";
import { usePlaceState } from "../workspace/place-state";
import { useDeckDesigns } from "./deck-designs";
import { anyFilter, choicesFor, type DeckFilters, type FilterChoices, type GivenAt, NO_FILTERS, stillThere, throughFilters } from "./deck-filter";
import { filterDecks } from "./deck-sort";

export interface DeckFind {
  /** As it stands in the field. */
  query: string;
  setQuery(text: string): void;
  /** The words the decks were found by: they follow the field in a moment, however many decks there are. */
  words: string;
  filters: DeckFilters;
  setFilters(filters: DeckFilters): void;
  choices: FilterChoices;
  /** The menu of filters is about to be opened: the designs are read for it. */
  wantDesigns(): void;
  /** The designs are still being read. */
  reading: boolean;
  /** Something is looked for, so some decks may be out of sight. */
  on: boolean;
  /** Shows every deck again: no words, no filters. */
  showAll(): void;
  /** The decks found, in the order they came in. */
  found: DeckInfo[];
  /** How many there are to find among. */
  total: number;
  /** The question in one text: another one has an order of its own (`useCalmOrder`). */
  asked: string;
}

interface Options {
  list: readonly DeckInfo[];
  notes: readonly NoteMeta[];
  /** The projects' names, by folder. */
  titles: ReadonlyMap<string, string>;
  /** When each talk was given. Without it the page has no filter for that. */
  given?: GivenAt | undefined;
}

export function useDeckFind({ list, notes, titles, given }: Options): DeckFind {
  const [query, setQuery] = usePlaceState("query", "");
  const [chosen, setFilters] = usePlaceState<DeckFilters>("filters", NO_FILTERS);
  const [wanted, setWanted] = useState(false);
  const designs = useDeckDesigns(list, wanted || chosen.design !== null);
  const facts = useMemo(() => ({ designs: designs.names, given }), [designs, given]);
  const choices = useMemo(() => choicesFor(list, titles, facts), [list, titles, facts]);
  const filters = useMemo(() => stillThere(chosen, choices, designs.read), [chosen, choices, designs]);
  const words = useDeferredValue(query);
  const found = useMemo(() => filterDecks(throughFilters(list, filters, facts), notes, words), [list, filters, facts, notes, words]);
  return {
    query,
    setQuery,
    words,
    filters,
    setFilters,
    choices,
    wantDesigns: () => setWanted(true),
    reading: !designs.read && (wanted || filters.design !== null),
    on: words.trim() !== "" || anyFilter(filters),
    showAll: () => {
      setQuery("");
      setFilters(NO_FILTERS);
    },
    found,
    total: list.length,
    asked: JSON.stringify([words.trim(), filters]),
  };
}
