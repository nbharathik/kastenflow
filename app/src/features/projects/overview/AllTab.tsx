// The overview's All tab: everything in the project (pages, cards and
// captures, whiteboards, decks, diagrams) as a table or a gallery, found as you type
// with the Library's search words (`tag:`, `type:`, `on:`, `created:`,
// `updated:`) and narrowed by type, tag and dates.

import "../../dashboard/dashboard.css";

import { useDeferredValue, useEffect, useMemo } from "react";

import { relativeTime, stampDay } from "../../../lib/dates";
import type { BoardInfo, DeckInfo, NoteMeta } from "../../../lib/vault/types";
import { openMenuHandlers } from "../../../shell/open-menu";
import { Button } from "../../../ui/Button";
import { FilterButton, FilterChips, type FilterDef } from "../../../ui/FilterChips";
import { Icon } from "../../../ui/Icon";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { SearchField } from "../../../ui/SearchField";
import { Segmented } from "../../../ui/Segmented";
import { BoardTile, DeckTile, NoteTile } from "../../dashboard/NoteTiles";
import { useDiagrams } from "../../diagrams/store";
import { HiddenMark } from "../../hidden-from-ai/HiddenMark";
import { useDayQuery, useFullText } from "../../library/data";
import { parseQuery } from "../../library/filters";
import { dateDef } from "../../library/library-filters";
import { usePlaceState } from "../../workspace/place-state";
import { usePrefs } from "../../workspace/prefs";
import { howFromView, useWorkspace } from "../../workspace/store";
import { DiagramItemTile } from "./DiagramItemTile";
import { NO_FILTERS, filterItems, firstDir, hasFilters, itemsOf, sortItems, tagCounts, typeLabel, type Item, type ItemFilters, type SortKey } from "./items";
import { useOverviewPrefs, type Mode } from "./overview-prefs";
import { Said } from "../../../ui/Said";

/** Rows drawn at once; "Show more" adds as many again. */
const PAGE = 200;

interface Props {
  folder: string;
  notes: NoteMeta[];
  boards: readonly BoardInfo[];
  decks: readonly DeckInfo[];
}

export function AllTab({ folder, notes, boards, decks }: Props) {
  const client = useWorkspace((s) => s.client);
  const weekStart = usePrefs((s) => s.weekStart);
  const [prefs, patch] = useOverviewPrefs(folder);
  const { filters, sort, mode } = prefs;
  const [text, setText] = usePlaceState("all text", "");
  const typed = useDeferredValue(text);
  const [limit, setLimit] = usePlaceState("all limit", PAGE);

  const diagrams = useDiagrams((s) => s.list);
  // The list is read again by itself when a diagram changes; here it is asked for the first time.
  useEffect(() => {
    if (!useDiagrams.getState().loaded) void useDiagrams.getState().load();
  }, [client]);

  const items = useMemo(() => itemsOf(notes, boards, decks, folder, diagrams), [notes, boards, decks, folder, diagrams]);
  const asked = useDayQuery(typed);
  const query = useMemo(() => parseQuery(asked), [asked]);
  // The core's search is told the project, so the full text it finds is this project's.
  const hits = useFullText(client, asked.trim() ? (client?.kind === "vault" ? `project:${folder} ${asked}` : asked) : "", notes);
  const shown = useMemo(() => sortItems(filterItems(items, filters, { query, hits, now: Date.now(), weekStart }), sort), [items, filters, query, hits, weekStart, sort]);
  const tags = useMemo(() => tagCounts(items), [items]);
  const drawn = shown.slice(0, limit);
  const filtering = hasFilters(filters) || typed.trim() !== "";
  const setFilters = (change: Partial<ItemFilters>) => {
    patch({ filters: { ...filters, ...change } });
    setLimit(PAGE);
  };
  const defs: FilterDef[] = [
    {
      id: "tag",
      label: "Tag",
      icon: "tag",
      value: filters.tag === null ? null : `#${filters.tag}`,
      chosen: filters.tag,
      options: tags.map((t) => ({ value: t.tag, label: `#${t.tag}`, detail: String(t.count) })),
      onPick: (tag) => setFilters({ tag }),
      onClear: () => setFilters({ tag: null }),
      list: true,
    },
    dateDef("updated", "Updated", "history", filters.updated, (updated) => setFilters({ updated })),
    dateDef("created", "Created", "calendar", filters.created, (created) => setFilters({ created })),
  ];
  const sortBy = (key: SortKey) => patch({ sort: sort.key === key ? { key, dir: sort.dir === "asc" ? "desc" : "asc" } : { key, dir: firstDir(key) } });

  return (
    <div className="kasten-overview-all">
      <div className="ui-tools" role="toolbar" aria-label="Find and filter">
        <SearchField
          value={text}
          onChange={(next) => {
            setText(next);
            setLimit(PAGE);
          }}
          placeholder="Find in this project"
          main
          input={{ "aria-description": "By words, or tag:x, type:card, on:2026-10, created:, updated:, after:, before:" }}
        />
        <FilterButton filters={defs} />
        <Segmented
          label="Type"
          value={filters.kind}
          choices={[
            { value: "all", label: "All" },
            { value: "page", label: "Pages" },
            { value: "card", label: "Cards" },
            { value: "board", label: "Whiteboards" },
            { value: "deck", label: "Decks" },
            { value: "diagram", label: "Diagrams" },
          ]}
          onChange={(kind) => setFilters({ kind })}
        />
        <FilterChips filters={defs} onClearAll={() => setFilters({ ...NO_FILTERS, kind: filters.kind })} />
        <span className="flex-1" />
        <Segmented
          label="Show as"
          value={mode}
          iconsOnly
          choices={[
            { value: "table", label: "Table", icon: "table" },
            { value: "gallery", label: "Gallery", icon: "gallery" },
          ]}
          onChange={(next: Mode) => patch({ mode: next })}
        />
      </div>

      <Said as="p" about="results" className="kasten-overview-count">
        {filtering ? `${shown.length.toLocaleString()} of ${items.length.toLocaleString()}` : `${items.length.toLocaleString()} ${items.length === 1 ? "thing" : "things"}`}
      </Said>

      {items.length === 0 ? (
        <p className="kasten-overview-empty">Nothing in this project yet. The + New menu makes a page, card, whiteboard, deck or diagram here.</p>
      ) : shown.length === 0 ? (
        <p className="kasten-overview-empty">Nothing matches. Try fewer filters.</p>
      ) : mode === "gallery" ? (
        <div className="kasten-tiles is-three" role="list" aria-label="Everything in this project">
          {drawn.map((item) => (
            <div key={item.key} role="listitem" className="contents">
              {item.note ? <NoteTile note={item.note} peek /> : item.board ? <BoardTile board={item.board} /> : item.deck ? <DeckTile deck={item.deck} /> : item.diagram ? <DiagramItemTile diagram={item.diagram} /> : null}
            </div>
          ))}
        </div>
      ) : (
        <ItemTable items={drawn} sort={sort} onSort={sortBy} />
      )}
      {shown.length > drawn.length && (
        <div className="mt-6 flex flex-col items-center gap-2">
          <p className="text-13 text-muted">
            Showing {drawn.length.toLocaleString()} of {shown.length.toLocaleString()}
          </p>
          <Button onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, shown.length - drawn.length)} more</Button>
        </div>
      )}
    </div>
  );
}

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "title", label: "Title" },
  { key: "type", label: "Type" },
  { key: "updated", label: "Updated" },
  { key: "created", label: "Created" },
];

function ItemTable({ items, sort, onSort }: { items: readonly Item[]; sort: { key: SortKey; dir: "asc" | "desc" }; onSort(key: SortKey): void }) {
  const open = useWorkspace((s) => s.openPath);
  return (
    <table className="ui-table kasten-overview-table">
      <thead>
        <tr>
          {COLUMNS.map((c) => (
            <th key={c.key} scope="col" aria-sort={sort.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
              <button type="button" onClick={() => onSort(c.key)}>
                {c.label}
                {sort.key === c.key && <Icon name={sort.dir === "asc" ? "chevron-up" : "chevron-down"} className="size-3" />}
              </button>
            </th>
          ))}
          <th scope="col">Tags</th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.key}>
            <td>
              <button type="button" className="kasten-overview-open" onClick={(event) => open(item.path, howFromView(event))} {...openMenuHandlers(item.path)}>
                <span className="kasten-overview-icon" aria-hidden="true">
                  <IconOrEmoji icon={item.icon} />
                </span>
                <span className="truncate">{item.title}</span>
                <HiddenMark path={item.path} />
              </button>
            </td>
            <td>{typeLabel(item)}</td>
            <td title={new Date(item.updated).toLocaleString()}>{relativeTime(item.updated)}</td>
            <td>{stampDay(item.createdDay)}</td>
            <td className="kasten-overview-tags">{item.tags.map((t) => `#${t}`).join(" ")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
