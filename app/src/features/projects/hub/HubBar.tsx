// The one quiet row over the projects: the search, the filters behind their
// button, and the sort. The filters that are on stand under it.

import type { ReactNode, RefObject } from "react";

import { FilterButton, FilterChips, type FilterDef } from "../../../ui/FilterChips";
import { SearchField } from "../../../ui/SearchField";
import { Dropdown } from "../../library/Dropdown";
import { SORTS, type SortId } from "./hub-model";

interface Props {
  field: RefObject<HTMLInputElement | null>;
  text: string;
  onText(text: string): void;
  filters: readonly FilterDef[];
  onClearFilters(): void;
  sort: SortId;
  onSort(sort: SortId): void;
  /** Arrow Down in the search field goes to the first card. */
  onDown(): void;
  /** How many of them are shown, while something narrows the list. */
  shown?: ReactNode;
}

export function HubBar({ field, text, onText, filters, onClearFilters, sort, onSort, onDown, shown }: Props) {
  return (
    <div className="kasten-hub-tools">
      <div className="kasten-hub-row-tools">
        <SearchField
          field={field}
          value={text}
          onChange={onText}
          placeholder="Search projects"
          keys="/"
          className="kasten-hub-find"
          input={{
            "aria-keyshortcuts": "/",
            spellCheck: false,
            autoComplete: "off",
            onKeyDown: (event) => {
              if (event.key !== "ArrowDown") return;
              event.preventDefault();
              onDown();
            },
          }}
        />
        <FilterButton filters={filters} />
        <span className="ml-auto">
          <Dropdown quiet label="Sort" value={sort} options={SORTS.map((s) => ({ value: s.id, label: s.label }))} onChange={(value) => onSort(value as SortId)} />
        </span>
      </div>
      {shown !== undefined && (
        <div className="kasten-hub-row-tools">
          <FilterChips filters={filters} onClearAll={onClearFilters} />
          <p className="kasten-hub-shown" aria-live="polite">
            {shown}
          </p>
        </div>
      )}
    </div>
  );
}
