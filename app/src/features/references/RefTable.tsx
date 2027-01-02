// The References table: one row for each reference, sortable by its column
// heads, ticked for actions on several, and moved through with the arrow keys.

import { useRef, type KeyboardEvent } from "react";

import { useFlip } from "../../lib/flip";
import type { KeyUses } from "../../lib/vault/reference-types";
import { Icon } from "../../ui/Icon";
import type { RefRow, RowOrder } from "./rows";

export interface Order {
  by: RowOrder;
  direction: "asc" | "desc";
}

interface Props {
  rows: readonly RefRow[];
  order: Order;
  onOrder(by: RowOrder): void;
  selected: string | null;
  onSelect(id: string): void;
  ticked: ReadonlySet<string>;
  onTick(id: string): void;
  onTickAll(on: boolean): void;
  uses: ReadonlyMap<string, KeyUses>;
}

/** The title has the most room: beside the panel the others go, those first that the panel says too. */
const ROOM = { authors: "@max-[38rem]:hidden", year: "@max-[28rem]:hidden", uses: "@max-[56rem]:hidden", link: "@max-[68rem]:hidden" };

const COLUMNS: { by: RowOrder; label: string; room?: string }[] = [
  { by: "title", label: "Title" },
  { by: "key", label: "Key" },
  { by: "authors", label: "Authors", room: ROOM.authors },
  { by: "year", label: "Year", room: ROOM.year },
];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "2 pages, 1 deck"; "Not cited" when it is cited nowhere; a dash while it is being read. */
export function citedIn(uses: KeyUses | undefined): string {
  if (!uses) return "…";
  const parts = [uses.pages.length > 0 ? plural(uses.pages.length, "page") : "", uses.decks.length > 0 ? plural(uses.decks.length, "deck") : ""].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "Not cited";
}

export function RefTable({ rows, order, onOrder, selected, onSelect, ticked, onTick, onTickAll, uses }: Props) {
  const body = useRef<HTMLTableSectionElement>(null);
  useFlip(body, rows.map((r) => r.id).join("\n"));
  const all = rows.length > 0 && rows.every((r) => ticked.has(r.id));

  /** Up and Down move to the next row and select it, as in a list. */
  const onKeyDown = (event: KeyboardEvent<HTMLTableSectionElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const buttons = [...(body.current?.querySelectorAll<HTMLButtonElement>("button[data-row]") ?? [])];
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = buttons[at + (event.key === "ArrowDown" ? 1 : -1)];
    if (at < 0 || !next) return;
    event.preventDefault();
    next.focus();
    onSelect(next.dataset.row!);
  };

  return (
    <table className="ui-table table-fixed">
      <caption className="sr-only">References</caption>
      <colgroup>
        <col className="w-9" />
        <col />
        <col className="w-44" />
        <col className={`w-40 ${ROOM.authors}`} />
        <col className={`w-14 ${ROOM.year}`} />
        <col className={`w-40 ${ROOM.link}`} />
        <col className={`w-32 ${ROOM.uses}`} />
      </colgroup>
      <thead className="sticky top-0 z-10 bg-canvas">
        <tr>
          <th scope="col" className="pl-2">
            <input type="checkbox" aria-label="Tick every reference shown" checked={all} onChange={(event) => onTickAll(event.target.checked)} />
          </th>
          {COLUMNS.map((column) => (
            <Head key={column.by} column={column} order={order} onOrder={onOrder} />
          ))}
          <th scope="col" className={ROOM.link}>
            Link
          </th>
          <th scope="col" className={ROOM.uses}>
            Cited in
          </th>
        </tr>
      </thead>
      <tbody ref={body} onKeyDown={onKeyDown}>
        {rows.map((row) => (
          // The key is the button; a press anywhere else in the row does the same.
          <tr
            key={row.id}
            data-flip={row.id}
            className={`cursor-pointer *:py-2 *:align-top ${selected === row.id ? "bg-selected" : ""}`}
            onClick={(event) => !(event.target as HTMLElement).closest("a, button, input") && !window.getSelection()?.toString() && onSelect(row.id)}
          >
            <td className="pl-2">
              <input type="checkbox" aria-label={`Tick ${row.key}`} checked={ticked.has(row.id)} onChange={() => onTick(row.id)} />
            </td>
            <td className="text-14 font-medium">{row.title || <span className="font-normal text-faint">No title</span>}</td>
            <td>
              <button type="button" data-row={row.id} aria-current={selected === row.id ? "true" : undefined} onClick={() => onSelect(row.id)} className="w-full truncate text-left font-mono text-12 hover:underline" title={`${row.key} in ${row.file}`}>
                {row.key}
              </button>
              <span className="mt-0.5 flex flex-wrap gap-1 text-12 text-muted">
                <span title={row.managed ? `In ${row.file}, which KastenFlow edits` : `In ${row.file}, which KastenFlow reads and does not change`}>{row.managed ? "Managed" : `External: ${row.file.slice(row.file.lastIndexOf("/") + 1)}`}</span>
                {row.duplicate && <span className="text-warning">Repeated</span>}
                {row.missing.length > 0 && <span title={`Missing: ${row.missing.join(", ")}`} data-tip="">Incomplete</span>}
              </span>
            </td>
            <td className={`truncate text-muted ${ROOM.authors}`} title={row.work.authors.join("; ")}>
              {row.authors || <span className="text-faint">No author</span>}
            </td>
            <td className={`tabular-nums text-muted ${ROOM.year}`}>{row.year || <span className="text-faint">—</span>}</td>
            <td className={ROOM.link}>
              {row.link ? (
                <a href={row.link.href} target="_blank" rel="noreferrer noopener" className="inline-flex max-w-full items-center gap-1 text-accent hover:underline" title={row.link.href}>
                  <span className="truncate">{row.link.text}</span>
                  <Icon name="external" className="size-3 shrink-0" />
                </a>
              ) : (
                <span className="text-faint">—</span>
              )}
            </td>
            <td className={`text-muted ${ROOM.uses}`}>{citedIn(uses.get(row.key))}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Head({ column, order, onOrder }: { column: (typeof COLUMNS)[number]; order: Order; onOrder(by: RowOrder): void }) {
  const active = order.by === column.by;
  return (
    <th scope="col" aria-sort={active ? (order.direction === "asc" ? "ascending" : "descending") : "none"} className={column.room}>
      <button type="button" onClick={() => onOrder(column.by)} aria-label={`Sort by ${column.label.toLowerCase()}`}>
        {column.label}
        {active && <Icon name={order.direction === "asc" ? "chevron-up" : "chevron-down"} className="size-3" />}
      </button>
    </th>
  );
}
