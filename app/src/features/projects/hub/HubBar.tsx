// The tools of the Projects hub: the status chips, Archived, what needs a look,
// the search, the sort and the gallery or list switch.

import { forwardRef, type KeyboardEvent } from "react";

import { Icon } from "../../../ui/Icon";
import { Kbd } from "../../../ui/Kbd";
import { Segmented } from "../../../ui/Segmented";
import { Dropdown } from "../../library/Dropdown";
import { SORTS, STATUS_FILTERS, type Focus, type HubLayout, type HubStats, type SortId, type StatusFilter } from "./hub-model";
import { StatStrip } from "./StatStrip";

interface Props {
  status: StatusFilter;
  onStatus(status: StatusFilter): void;
  counts: Record<StatusFilter, number>;
  archived: boolean;
  archivedCount: number;
  onArchived(on: boolean): void;
  stats: HubStats;
  focus: Focus | null;
  onFocus(focus: Focus | null): void;
  text: string;
  onText(text: string): void;
  sort: SortId;
  onSort(sort: SortId): void;
  layout: HubLayout;
  onLayout(layout: HubLayout): void;
  /** Arrow Down in the search field goes to the projects. */
  onDown(): void;
}

export const HubBar = forwardRef<HTMLInputElement, Props>(function HubBar(props, field) {
  const { status, onStatus, counts, archived, archivedCount, onArchived, stats, focus, onFocus, text, onText, sort, onSort, layout, onLayout, onDown } = props;
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      onDown();
    } else if (event.key === "Escape" && text) {
      // The first Escape empties the field; the next one leaves it.
      event.preventDefault();
      event.stopPropagation();
      onText("");
    }
  };
  return (
      <div className="kasten-hub-tools">
        <div role="group" aria-label="Status" className="kasten-hub-chipset">
          {STATUS_FILTERS.map((f) => (
            <button key={f.id} type="button" className="kasten-hub-filter" aria-pressed={status === f.id} onClick={() => onStatus(f.id)}>
              {f.label} <span className="kasten-hub-filter-count">{counts[f.id]}</span>
            </button>
          ))}
        </div>
        <button type="button" className="kasten-hub-filter" aria-pressed={archived} title="Show the archived projects" onClick={() => onArchived(!archived)}>
          <Icon name="archive" className="size-3.5" />
          Archived <span className="kasten-hub-filter-count">{archivedCount}</span>
        </button>
        <StatStrip stats={stats} focus={focus} onFocus={onFocus} />
        <span className="flex-1" />
        <label className="kasten-hub-find">
          <Icon name="search" className="size-[15px] shrink-0 text-faint" />
          <input ref={field} type="text" value={text} placeholder="Search projects" aria-label="Search projects" aria-keyshortcuts="/" spellCheck={false} autoComplete="off" onChange={(event) => onText(event.target.value)} onKeyDown={keys} />
          {text ? (
            <button type="button" className="kasten-hub-find-clear" aria-label="Clear the search" onClick={() => onText("")}>
              <Icon name="close" className="size-3.5" />
            </button>
          ) : (
            <Kbd keys="/" />
          )}
        </label>
        <Dropdown label="Sort" value={sort} options={SORTS.map((s) => ({ value: s.id, label: s.label }))} onChange={(value) => onSort(value as SortId)} />
        <Segmented
          label="Layout"
          value={layout}
          choices={[
            { value: "gallery", label: "Gallery", icon: "gallery" },
            { value: "list", label: "List", icon: "list" },
          ]}
          onChange={onLayout}
          iconsOnly
        />
      </div>
  );
});
