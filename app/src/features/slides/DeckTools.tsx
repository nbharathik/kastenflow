import type { RefObject } from "react";

import { SearchField } from "../../ui/SearchField";
import { Segmented } from "../../ui/Segmented";
import { type ListKeys, useListField } from "../../ui/useListKeys";
import type { DeckSort } from "./deck-sort";
import type { ProjectChoice } from "./deck-menu";
import { type DeckView, HOME_SORTS, VIEWS } from "./home-prefs";

const ICONS = { grid: "layout", list: "list" } as const;

interface Props {
  /** The row's element, in which the view finds the search field for "/". */
  row: RefObject<HTMLDivElement | null>;
  keys: ListKeys;
  query: string;
  onQuery(text: string): void;
  sort: DeckSort;
  onSort(sort: DeckSort): void;
  view: DeckView;
  onView(view: DeckView): void;
  /** The projects some deck is in: with none there is nothing to choose. */
  projects: readonly ProjectChoice[];
  /** The one shown; `""` for the decks in none, null for all. */
  project: string | null;
  onProject(project: string | null): void;
}

/** One line over the decks: find, the project, the order, and cards or rows. ↑ ↓ and Enter in the field go to the decks. */
export function DeckTools({ row, keys, query, onQuery, sort, onSort, view, onView, projects, project, onProject }: Props) {
  const field = useListField(keys, "grid");
  return (
    <div ref={row} className="mb-4 flex flex-wrap items-center gap-2">
      <SearchField value={query} onChange={onQuery} placeholder="Find a deck" className="min-w-[140px] max-w-60 flex-1 basis-0" input={field} />
      {projects.length > 0 && (
        <select aria-label="Show decks of" value={project ?? "*"} onChange={(event) => onProject(event.target.value === "*" ? null : event.target.value)} className="sh-select max-w-[150px]">
          <option value="*">All projects</option>
          <option value="">Not in a project</option>
          {projects.map((choice) => (
            <option key={choice.key} value={choice.key}>
              {choice.title}
            </option>
          ))}
        </select>
      )}
      <span className="ml-auto" />
      <Segmented<DeckSort> label="Sort decks by" value={sort} choices={HOME_SORTS} onChange={onSort} />
      <Segmented<DeckView> label="Show decks as" value={view} choices={VIEWS.map((choice) => ({ ...choice, icon: ICONS[choice.value] }))} iconsOnly onChange={onView} />
    </div>
  );
}
