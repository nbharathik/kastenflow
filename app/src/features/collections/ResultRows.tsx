// What a collection found, as a table, a list or a gallery. Reading only: a
// row is selected to preview and ticked to act on; nothing here edits a note.
// The table and the list stand in a RowList, which has the keys and the clicks.

import "../dashboard/dashboard.css";

import { relativeTime, stampDay } from "../../lib/dates";
import type { NoteMeta, PropDef } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { useRowState } from "../../ui/Row";
import { RowList } from "../../ui/RowList";
import { useListState, type ListKeys } from "../../ui/useListKeys";
import { NoteTile } from "../dashboard/NoteTiles";
import { BUILT_IN, valueOf } from "../tags/model";
import { shortValue, Values } from "../tags/views/ListView";
import { iconOf, startOf, titleOf } from "../workspace/names";

/** The columns a table shows unless the collection names some. */
export const DEFAULT_COLUMNS = ["title", "updated"] as const;

export interface RowsProps {
  notes: readonly NoteMeta[];
  /** Property keys and built-in fields, in order. */
  columns: readonly string[];
  defs: ReadonlyMap<string, PropDef>;
  /** The keys of the table or the list. */
  keys: ListKeys;
}

const FOUND = "What the collection found";
const label = (key: string) => BUILT_IN[key] ?? key;

function cell(note: NoteMeta, key: string, defs: ReadonlyMap<string, PropDef>): string {
  if (key === "updated" || key === "created") return stampDay(valueOf(note, key)) || relativeTime(note.modified);
  if (key === "modified") return relativeTime(note.modified);
  if (key === "project") return note.project ?? "";
  if (key === "type") return note.kind;
  return shortValue(valueOf(note, key), defs.get(key));
}

/** What every row says of itself, and how it looks: the one in the preview, the one the keys are on, the picked ones. */
function useResultRow(keys: ListKeys, path: string) {
  const { current, picked } = useRowState(path);
  const open = useListState(keys, (s) => s.peek === path);
  const row = {
    id: keys.domId(path),
    "data-row": path,
    "data-flip": path,
    role: "row",
    "aria-selected": picked,
    "aria-current": open ? ("true" as const) : undefined,
    "data-current": current ? "" : undefined,
    "data-open": open ? "" : undefined,
  };
  return { row, picked, open };
}

function PickMark({ picked, title }: { picked: boolean; title: string }) {
  return (
    <span role="checkbox" aria-checked={picked} aria-label={`Pick ${title}`} className={`grid size-4 shrink-0 place-items-center rounded-[4px] border ${picked ? "border-accent bg-accent text-on-accent" : "border-muted/60"}`}>
      {picked && <Icon name="check" className="size-3" strokeWidth={3} />}
    </span>
  );
}

interface RowProps {
  note: NoteMeta;
  keys: ListKeys;
}

function TableRow({ note, keys, columns, defs }: RowProps & { columns: readonly string[]; defs: ReadonlyMap<string, PropDef> }) {
  const { row, picked, open } = useResultRow(keys, note.path);
  return (
    <tr {...row} className={`ui-own-row cursor-default select-none border-t border-line ${open ? "bg-hover" : "hover:bg-hover/60"}`}>
      <td role="gridcell" data-pick="" className="px-2 py-1.5">
        <PickMark picked={picked} title={titleOf(note)} />
      </td>
      {columns.map((key) =>
        key === "title" ? (
          <td key={key} role="gridcell" className="w-1/2 max-w-0 px-2 py-1.5">
            <span className="flex min-w-0 items-center gap-2 font-medium">
              <IconOrEmoji icon={iconOf(note)} />
              <span className="truncate">{titleOf(note)}</span>
            </span>
          </td>
        ) : (
          <td key={key} role="gridcell" className="max-w-[18rem] truncate px-2 py-1.5 text-muted">
            {cell(note, key, defs)}
          </td>
        ),
      )}
    </tr>
  );
}

export function ResultTable({ notes, columns, defs, keys }: RowsProps) {
  const shown = columns.length > 0 ? columns : DEFAULT_COLUMNS;
  return (
    <RowList label={FOUND} keys={keys} still>
      <table className="w-full border-collapse text-14" role="presentation">
        <thead role="rowgroup">
          <tr role="row" className="text-left text-12 text-muted">
            <th role="columnheader" className="w-8 px-2 py-1.5 font-medium">
              <span className="sr-only">Pick</span>
            </th>
            {shown.map((key) => (
              <th key={key} role="columnheader" className="px-2 py-1.5 font-medium">
                {label(key)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {notes.map((note) => (
            <TableRow key={note.path} note={note} keys={keys} columns={shown} defs={defs} />
          ))}
        </tbody>
      </table>
    </RowList>
  );
}

function ListRow({ note, keys, shown }: RowProps & { shown: PropDef[] }) {
  const { row, picked, open } = useResultRow(keys, note.path);
  return (
    <li {...row} className={`ui-own-row cursor-default select-none ${open ? "bg-hover" : "hover:bg-hover/60"}`}>
      <span role="gridcell" data-pick="" className="flex items-center self-stretch px-3">
        <PickMark picked={picked} title={titleOf(note)} />
      </span>
      <span role="gridcell" className="flex min-w-0 flex-1 items-center gap-3 py-[9px]">
        <span aria-hidden="true" className="kasten-tag-icon">
          <IconOrEmoji icon={iconOf(note)} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{titleOf(note)}</span>
          {note.excerpt && <span className="block truncate text-13 text-muted">{startOf(note)}</span>}
        </span>
        <Values note={note} defs={shown} />
      </span>
    </li>
  );
}

export function ResultList({ notes, columns, defs, keys }: RowsProps) {
  const shown = columns.filter((key) => key !== "title" && defs.has(key)).slice(0, 3).map((key) => defs.get(key)!);
  return (
    <RowList label={FOUND} keys={keys} still>
      <ul role="presentation" className="kasten-tag-list">
        {notes.map((note) => (
          <ListRow key={note.path} note={note} keys={keys} shown={shown} />
        ))}
      </ul>
    </RowList>
  );
}

export function ResultGallery({ notes, columns, defs }: Omit<RowsProps, "keys">) {
  const shown = columns.filter((key) => key !== "title" && defs.has(key)).slice(0, 3).map((key) => defs.get(key)!);
  return (
    <div className="kasten-tiles is-four" aria-label={FOUND}>
      {notes.map((note) => (
        <NoteTile key={note.path} note={note} peek detail={shown.length ? <Values note={note} defs={shown} /> : undefined} />
      ))}
    </div>
  );
}
