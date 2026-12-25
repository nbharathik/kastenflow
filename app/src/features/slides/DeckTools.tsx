import type { RefObject } from "react";

import { SearchField } from "../../ui/SearchField";
import { Segmented } from "../../ui/Segmented";
import { type ListKeys, useListField } from "../../ui/useListKeys";
import type { DeckSort } from "./deck-sort";
import { DeckFilter } from "./DeckFilter";
import { type DeckView, HOME_SORTS, VIEWS } from "./home-prefs";
import type { DeckFind } from "./use-deck-find";

const ICONS = { grid: "layout", list: "list" } as const;

interface Props {
  /** The row's element, in which the view finds the search field for "/". */
  row: RefObject<HTMLDivElement | null>;
  keys: ListKeys;
  /** What is looked for, with every filter (use-deck-find.ts). */
  find: DeckFind;
  sort: DeckSort;
  onSort(sort: DeckSort): void;
  view: DeckView;
  onView(view: DeckView): void;
}

/** One line over the decks: find, the filters, the order, and cards or rows. ↑ ↓ and Enter in the field go to the decks. */
export function DeckTools({ row, keys, find, sort, onSort, view, onView }: Props) {
  const field = useListField(keys, "grid");
  return (
    <div ref={row} className="mb-4 flex flex-wrap items-center gap-2">
      <SearchField value={find.query} onChange={find.setQuery} placeholder="Find a deck" className="min-w-[140px] max-w-60 flex-1 basis-0" input={field} />
      <DeckFilter find={find} />
      <span className="ml-auto" />
      <Segmented<DeckSort> label="Sort decks by" value={sort} choices={HOME_SORTS} onChange={onSort} />
      <Segmented<DeckView> label="Show decks as" value={view} choices={VIEWS.map((choice) => ({ ...choice, icon: ICONS[choice.value] }))} iconsOnly onChange={onView} />
    </div>
  );
}
