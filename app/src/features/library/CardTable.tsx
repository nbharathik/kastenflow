import { memo, useEffect, useMemo, useRef } from "react";

import { relativeTime } from "../../lib/dates";
import type { NoteStats } from "../../lib/vault/types";
import { HiddenMark } from "../hidden-from-ai/HiddenMark";
import { useRowState } from "../../ui/Row";
import { useRowList } from "../../ui/RowList";
import { RowMore } from "../../ui/RowMore";
import { useListState } from "../../ui/useListKeys";
import { kindLabel, type Row, type Sort, type SortKey } from "./filters";
import { GroupBox } from "./GroupBox";
import { GroupHeading } from "./GroupHeading";
import { shownRows, type Group, type GroupBy } from "./groups";
import { AgentStar, Glyph, Marked, TagChips, fullDate } from "./parts";
import { KindTile } from "./kind-tile";

export interface CardTableProps {
  /** The rows as drawn, in groups (one group with no heading when not grouped). */
  groups: readonly Group[];
  /** What the rows are grouped by: the groups have headings then, which fold them. */
  by: GroupBy;
  selected: ReadonlySet<string>;
  stats: ReadonlyMap<string, NoteStats> | null;
  tagColors: Record<string, string>;
  /** Notes with agent writing to review. */
  marked: ReadonlySet<string>;
  /** Search words to mark in titles. */
  words: readonly string[];
  sort: Sort;
  onSort(key: SortKey): void;
  /** The header checkbox: everything shown, or nothing. */
  onCheckAll(): void;
}

// A title always has the most room: it takes what the other columns leave, and they come as the table gets wider, the most needed first.
const ROOM = {
  title: "",
  updated: "",
  place: "hidden @xl:table-cell",
  backlinks: "hidden @2xl:table-cell",
  tags: "hidden @3xl:table-cell",
  boards: "hidden @4xl:table-cell",
  type: "hidden @5xl:table-cell",
  created: "hidden @5xl:table-cell",
} satisfies Partial<Record<SortKey, string>>;

const COLUMNS: { key: keyof typeof ROOM; label: string; width: string; right?: boolean }[] = [
  { key: "title", label: "Title", width: "" },
  { key: "type", label: "Type", width: "w-[80px]" },
  { key: "place", label: "Project", width: "w-[124px]" },
  { key: "tags", label: "Tags", width: "w-[160px]" },
  { key: "created", label: "Created", width: "w-[104px]" },
  { key: "updated", label: "Updated", width: "w-[104px]" },
  { key: "boards", label: "Boards", width: "w-[68px]", right: true },
  { key: "backlinks", label: "Backlinks", width: "w-[84px]", right: true },
];
/** What the headings of the groups say already is no column as well. */
const SAID: Partial<Record<GroupBy, keyof typeof ROOM>> = { project: "place", type: "type" };

/** Every note as a row, under foldable headings when grouped: click a header
 * to sort, tick rows to act on them together. It stands in a RowList, which has
 * the keys and the clicks and is the grid that these are the rows of. */
export function CardTable({ groups, by, selected, stats, tagColors, marked, words, sort, onSort, onCheckAll }: CardTableProps) {
  const rows = useMemo(() => shownRows(groups), [groups]);
  const all = rows.length > 0 && rows.every((r) => selected.has(r.path));
  const some = !all && rows.some((r) => selected.has(r.path));
  const header = useRef<HTMLInputElement>(null);
  const said = SAID[by];
  const columns = COLUMNS.filter((column) => column.key !== said);
  useEffect(() => {
    if (header.current) header.current.indeterminate = some;
  }, [some]);

  return (
    <div className="@container overflow-x-auto rounded-xl border border-line bg-raised shadow-card">
      <table className="w-full table-fixed border-collapse text-13" role="presentation">
        <thead role="rowgroup">
          <tr role="row" className="border-b border-line bg-panel/70 text-left text-12 text-muted">
            <th role="columnheader" className="w-11 py-2 pl-4 pr-2 font-medium">
              <input
                ref={header}
                type="checkbox"
                aria-label="Pick all shown"
                checked={all}
                onChange={onCheckAll}
                className="size-3.5 cursor-pointer accent-accent"
              />
            </th>
            {columns.map((column) => {
              const active = sort.key === column.key;
              return (
                <th
                  key={column.key}
                  role="columnheader"
                  aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                  className={`${column.width} ${ROOM[column.key]} py-1.5 pr-3 font-medium ${column.right ? "text-right" : ""}`}
                >
                  <button
                    type="button"
                    onClick={() => onSort(column.key)}
                    className={`inline-flex items-center gap-1 rounded px-1 py-0.5 outline-none transition-colors hover:bg-line/50 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent ${active ? "text-ink" : ""} ${column.right ? "-mr-1" : "-ml-1"}`}
                  >
                    {column.label}
                    {active && <Glyph name={sort.dir === "asc" ? "up" : "down"} className="size-3" />}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        {groups.map((group) => (
          <GroupBox as="tbody" key={group.key} open={!group.folded} label={group.label || undefined}>
            {by !== "none" && (
              <tr role="presentation" className="border-b border-line/70 bg-panel/40">
                <th role="presentation" colSpan={2} className="whitespace-nowrap px-2 py-1 text-left font-normal">
                  <GroupHeading group={group} tagColors={tagColors} />
                </th>
                {/* One cell for each column that shows: a cell over more columns than there are would take the titles' room. */}
                {columns.slice(1).map((column) => (
                  <td key={column.key} role="presentation" className={ROOM[column.key]} />
                ))}
              </tr>
            )}
            {group.rows.map((row) => (
              <TableRow key={row.path} row={row} stats={stats?.get(row.path)} tagColors={tagColors} marked={marked.has(row.path)} words={words} said={said} />
            ))}
          </GroupBox>
        ))}
      </table>
    </div>
  );
}

interface RowProps {
  row: Row;
  stats: NoteStats | undefined;
  tagColors: Record<string, string>;
  marked: boolean;
  words: readonly string[];
  /** The column that is left out, as the group's heading says it. */
  said: keyof typeof ROOM | undefined;
}

const TableRow = memo(function TableRow({ row, stats, tagColors, marked, words, said }: RowProps) {
  const keys = useRowList()!.keys;
  const { current, picked } = useRowState(row.path);
  const open = useListState(keys, (s) => s.peek === row.path);
  return (
    <tr
      id={keys.domId(row.path)}
      data-row={row.path}
      data-flip={row.path}
      data-ahead={row.path}
      role="row"
      aria-selected={picked}
      aria-current={open ? "true" : undefined}
      data-current={current ? "" : undefined}
      data-open={open ? "" : undefined}
      draggable
      className={`ui-own-row kasten-library-item group cursor-pointer select-none border-b border-line/70 transition-colors last:border-b-0 ${picked ? "bg-soft" : "hover:bg-panel"}`}
    >
      <td role="gridcell" data-pick="" className="py-2 pl-4 pr-2">
        <span
          role="checkbox"
          aria-checked={picked}
          aria-label={`Pick ${row.title}`}
          className={`kasten-library-check grid size-3.5 place-items-center rounded-[4px] border ${picked ? "border-accent bg-accent text-on-accent" : "border-muted/60 text-transparent"}`}
        >
          <Glyph name="tick" className="size-2.5" />
        </span>
      </td>
      <td role="gridcell" className="py-2 pr-3">
        <span className="flex max-w-full items-center gap-2 font-medium text-ink">
          <KindTile kind={row.note.kind} icon={row.icon} small />
          <span className="truncate" title={row.title}>
            <Marked text={row.title} words={words} />
          </span>
          {marked && <AgentStar />}
          <HiddenMark path={row.path} />
          <span className="ui-card-more -my-1 ml-auto">
            <RowMore id={row.path} title={row.title} />
          </span>
        </span>
      </td>
      {said !== "type" && <td role="gridcell" className={`truncate py-2 pr-3 text-muted ${ROOM.type}`}>{kindLabel(row.note.kind)}</td>}
      {said !== "place" && (
        <td role="gridcell" className={`truncate py-2 pr-3 text-muted ${ROOM.place}`} title={row.placeLabel}>
          {row.placeLabel}
        </td>
      )}
      <td role="gridcell" className={`py-2 pr-3 ${ROOM.tags}`}>
        <TagChips tags={row.note.tags} colors={tagColors} max={2} small />
      </td>
      <td role="gridcell" className={`truncate py-2 pr-3 text-muted ${ROOM.created}`} title={row.created === null ? undefined : fullDate(row.created)}>
        {row.created === null ? "—" : relativeTime(row.created)}
      </td>
      <td role="gridcell" className="truncate py-2 pr-3 text-muted" title={fullDate(row.updated)}>
        {relativeTime(row.updated)}
      </td>
      <Count value={stats?.boards} className={ROOM.boards} />
      <Count value={stats?.backlinks} className={ROOM.backlinks} />
    </tr>
  );
});

function Count({ value, className = "" }: { value: number | undefined; className?: string }) {
  return <td role="gridcell" className={`py-2 pr-4 text-right tabular-nums ${value ? "text-ink" : "text-muted/60"} ${className}`}>{value ?? "–"}</td>;
}
