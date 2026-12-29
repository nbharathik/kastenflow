// How the Library's cards are arranged: their order, and the headings over them.

import { Dropdown } from "./Dropdown";
import { SORTS, SORT_LABELS, firstDir, type Sort } from "./filters";
import { GROUPS, type GroupBy } from "./groups";
import { Glyph } from "./parts";

/** Updated, Created, Title or Most linked, and which way. */
export function SortControl({ sort, onSort }: { sort: Sort; onSort(sort: Sort): void }) {
  const preset = SORTS.some((s) => s.key === sort.key);
  return (
    <div className="flex items-center">
      <Dropdown
        quiet
        label="Sort"
        value={sort.key}
        display={`Sort: ${SORT_LABELS[sort.key]}`}
        onChange={(v) => onSort({ key: v as Sort["key"], dir: SORTS.find((s) => s.key === v)?.dir ?? firstDir(v as Sort["key"]) })}
        options={[...SORTS.map((s) => ({ value: s.key, label: s.label })), ...(preset ? [] : [{ value: sort.key, label: SORT_LABELS[sort.key] }])]}
      />
      <button
        type="button"
        aria-label={sort.dir === "asc" ? "Ascending; switch to descending" : "Descending; switch to ascending"}
        title={sort.dir === "asc" ? "Ascending" : "Descending"}
        onClick={() => onSort({ ...sort, dir: sort.dir === "asc" ? "desc" : "asc" })}
        className="ui-icon-btn"
      >
        <Glyph name={sort.dir === "asc" ? "up" : "down"} className="size-3.5" />
      </button>
    </div>
  );
}

/** How cards are grouped under headings: none, type, project, tag, month or week. */
export function GroupControl({ group, onGroup }: { group: GroupBy; onGroup(group: GroupBy): void }) {
  return (
    <Dropdown
      quiet
      label="Group by"
      value={group}
      display={group === "none" ? "Group: none" : `Group: ${GROUPS.find((g) => g.id === group)?.label.toLowerCase()}`}
      onChange={(v) => onGroup(v as GroupBy)}
      options={GROUPS.map((g) => ({ value: g.id, label: g.label }))}
    />
  );
}
