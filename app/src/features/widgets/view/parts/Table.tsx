// Rows and columns: the part's own rows, which can be typed in, a table of the
// page, or what a question finds. A header sorts what is seen and writes
// nothing. A change of a cell writes its row's line and leaves the others.

import "./data.css";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { Icon } from "../../../../ui/Icon";
import { useWorkspace } from "../../../workspace/store";
import { limitOf, nothing } from "../../data/query";
import { inOrder, told, totalOf, withCell, type Cell, type Column, type Row } from "../../data/table-rows";
import { useTable } from "../../data/use-table";
import { slug } from "../../model/names";
import { figure } from "../../model/sums";
import { all, cells as cellsIn, cellsLine, LIMITS, num, one, pick, yes } from "../../model/table";
import { useWidget, type PartProps } from "../host";
import { More, opens, Quiet } from "./live-bits";
import { Title } from "./Title";

/** More rows than this are drawn when they are asked for. */
const DRAWN = 100;

interface Place {
  /** The row's place among the lines; one past the last is the new row. */
  row: number;
  column: number;
}

const EMPTY: Cell = { text: "", value: null };

export const TablePart = memo(function TablePart({ part }: PartProps) {
  const { host, tell } = useWidget();
  const root = useRef<HTMLDivElement>(null);
  const { from, rows: table, problem, answer } = useTable(part, host, root);
  const [everything, setEverything] = useState(false);
  const [clicked, setClicked] = useState<{ column: string; down: boolean } | "none" | null>(null);

  const { path } = part;
  // The part's own rows the sums read by themselves.
  const said = useMemo(() => (table && from !== "own" ? told(table) : null), [table, from]);
  useEffect(() => {
    if (said) tell(path, said);
  }, [tell, path, said]);

  // A header that was clicked goes before the order the table asks for.
  const set = slug(one(part, "sort") ?? "");
  const sort = clicked === "none" ? null : (clicked ?? (set ? { column: set, down: pick(part, "order") === "down" } : null));
  const by = table && sort ? table.columns.findIndex((c) => c.slug === sort.column) : -1;
  const ordered = useMemo(() => (table ? (by >= 0 ? inOrder(table.rows, by, sort!.down) : table.rows) : []), [table, by, sort?.down]);

  const edit = from === "own" && host.editable && yes(part, "edit");
  const most = from === "question" ? limitOf(part) : everything ? Infinity : DRAWN;
  const shown = ordered.length > most ? ordered.slice(0, most) : ordered;

  if (problem || !table) {
    return (
      <div ref={root} className="kasten-w-tablepart" aria-busy={!problem || undefined}>
        <Title text={part.title} />
        {problem && <Quiet>{problem}</Quiet>}
      </div>
    );
  }
  const totals = all(part, "total").flatMap(cellsIn);
  const how = { unit: one(part, "unit"), decimals: num(part, "decimals") };
  const none = from === "question" ? nothing(answer.question) : table.columns.length === 0 ? "This table has no columns yet" : "No rows yet";
  return (
    <div ref={root} className="kasten-w-tablepart">
      <Title text={part.title} />
      {table.columns.length === 0 || (table.rows.length === 0 && !edit) ? (
        <Quiet>{none}</Quiet>
      ) : (
        <Grid
          part={part}
          title={part.title || "Table"}
          columns={table.columns}
          rows={shown}
          opensAt={table.opens}
          edit={edit}
          how={how}
          sorted={by >= 0 ? { at: by, down: sort!.down } : null}
          onSort={(column) => {
            const same = sort?.column === column.slug;
            setClicked(!same ? { column: column.slug, down: false } : sort.down ? "none" : { column: column.slug, down: true });
          }}
          totals={totals.map((asked, i) => (i < table.columns.length ? totalOf(asked, table.rows, i) : null))}
        />
      )}
      {from === "question" ? (
        <More count={ordered.length - shown.length} question={answer.question} />
      ) : (
        ordered.length > shown.length && (
          <button type="button" className="kasten-w-more" onClick={() => setEverything(true)}>
            Show all {ordered.length}
          </button>
        )
      )}
    </div>
  );
});

interface GridProps extends PartProps {
  title: string;
  columns: readonly Column[];
  rows: readonly Row[];
  opensAt: number;
  edit: boolean;
  how: { unit?: string; decimals?: number };
  sorted: { at: number; down: boolean } | null;
  onSort(column: Column): void;
  totals: readonly (number | string | null)[];
}

const nameOf = (column: Column, i: number) => column.name || `Column ${i + 1}`;

function Grid({ part, title, columns, rows, opensAt, edit, how, sorted, onSort, totals }: GridProps) {
  const { host } = useWidget();
  const box = useRef<HTMLTableElement>(null);
  const lines = all(part, "row");
  const latest = useRef(lines);
  latest.current = lines;
  const [at, setAt] = useState<Place | null>(null);
  const [typing, setTyping] = useState<(Place & { text: string }) | null>(null);
  // A new row is written once something is typed in it.
  const [adding, setAdding] = useState(false);
  const refocus = useRef<Place | null>(null);
  /** The row written last by "New row": Enter in it goes on to another. */
  const fresh = useRef(-1);

  const typed = columns.map((c, i) => (c.calc ? -1 : i)).filter((i) => i >= 0);
  const shown = adding ? [...rows, { at: lines.length, cells: columns.map(() => EMPTY) }] : rows;
  const current = at && shown.some((r) => r.at === at.row) && at.column < columns.length ? at : shown[0] ? { row: shown[0].at, column: 0 } : null;

  const cellAt = (place: Place) => box.current?.querySelector<HTMLElement>(`[data-cell="${place.row}:${place.column}"]`);
  useLayoutEffect(() => {
    if (typing || !refocus.current) return;
    cellAt(refocus.current)?.focus();
    refocus.current = null;
  });

  const go = (place: Place) => {
    setAt(place);
    refocus.current = place;
  };
  const begin = (place: Place, text?: string) => {
    if (!edit || columns[place.column]!.calc) return;
    setAt(place);
    setTyping({ ...place, text: text ?? cellsIn(lines[place.row] ?? "")[place.column] ?? "" });
  };
  const write = (next: string[]) => {
    latest.current = next;
    host.change(part.path, { row: next.length > 0 ? next : null });
  };
  /** Keeps what was typed. Whether a row stands at its place now. */
  const keep = (): boolean => {
    if (!typing) return true;
    const { row, column, text } = typing;
    setTyping(null);
    const now = latest.current;
    const was = cellsIn(now[row] ?? "")[column] ?? "";
    if (text.trim() === was) return row < now.length;
    if (row < now.length) write(withCell(now, row, column, text));
    else {
      fresh.current = row;
      write([...now, cellsLine(typed.map((i) => (i === column ? text : "")))]);
      setAdding(false);
    }
    return true;
  };
  const remove = (row: number) => {
    const now = latest.current;
    const line = now[row];
    const place = shown.findIndex((r) => r.at === row);
    if (line === undefined) return setAdding(false);
    fresh.current = -1;
    write(now.filter((_, i) => i !== row));
    // The row that takes its place; the lines after it have moved up by one.
    const next = shown[place + 1] ?? shown[place - 1];
    if (next) go({ row: next.at > row ? next.at - 1 : next.at, column: current?.column ?? 0 });
    useWorkspace.getState().toast("Row deleted", {
      label: "Undo",
      run: () => {
        const rest = [...latest.current];
        rest.splice(Math.min(row, rest.length), 0, line);
        write(rest);
        return true;
      },
    });
  };
  const addRow = () => {
    if (lines.length >= LIMITS.rows || typed.length === 0) return;
    setAdding(true);
    setAt({ row: lines.length, column: typed[0]! });
    setTyping({ row: lines.length, column: typed[0]!, text: "" });
  };

  /** From a cell being typed in: Tab goes to the next one, Enter to the one below, as in a spreadsheet. */
  const onFieldKey = (e: KeyboardEvent) => {
    if (!typing || e.nativeEvent.isComposing) return;
    const here = shown.findIndex((r) => r.at === typing.row);
    const isNew = typing.row >= lines.length;
    if (e.key === "Escape") {
      setTyping(null);
      if (isNew) setAdding(false);
      go(isNew ? { row: rows.at(-1)?.at ?? 0, column: typing.column } : typing);
    } else if (e.key === "Enter") {
      const stands = keep();
      const below = shown[here + 1];
      if (!stands) {
        setAdding(false);
        go({ row: rows.at(-1)?.at ?? 0, column: typing.column });
      } else if (below) go({ row: below.at, column: typing.column });
      else if ((isNew || typing.row === fresh.current) && latest.current.length < LIMITS.rows) {
        // One row after the other, until Enter in an empty one ends it.
        const row = latest.current.length;
        setAdding(true);
        setAt({ row, column: typed[0]! });
        setTyping({ row, column: typed[0]!, text: "" });
      } else go(typing);
    } else if (e.key === "Tab") {
      const step = e.shiftKey ? -1 : 1;
      const place = typed.indexOf(typing.column) + step;
      const row = place < 0 ? shown[here - 1] : place >= typed.length ? shown[here + 1] : shown[here]!;
      keep();
      if (!row) go(typing);
      else {
        const column = typed[(place + typed.length) % typed.length]!;
        const next = { row: row.at, column };
        setAt(next);
        setTyping({ ...next, text: cellsIn(latest.current[row.at] ?? "")[column] ?? "" });
      }
    } else {
      // Letters and arrows belong to the field, not to the page round it.
      if (!e.ctrlKey && !e.metaKey) e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  const onCellKey = (e: KeyboardEvent, place: Place) => {
    // What is typed in a field is not for its cell.
    if (e.target !== e.currentTarget || e.ctrlKey || e.metaKey || e.altKey) return;
    const here = shown.findIndex((r) => r.at === place.row);
    const to = (row: number, column: number) => go({ row: shown[Math.max(0, Math.min(shown.length - 1, row))]!.at, column: Math.max(0, Math.min(columns.length - 1, column)) });
    if (e.key === "ArrowDown") to(here + 1, place.column);
    else if (e.key === "ArrowUp") to(here - 1, place.column);
    else if (e.key === "ArrowRight") to(here, place.column + 1);
    else if (e.key === "ArrowLeft") to(here, place.column - 1);
    else if (e.key === "Home") to(here, 0);
    else if (e.key === "End") to(here, columns.length - 1);
    else if (e.key === "Enter" || e.key === "F2") begin(place);
    else if (e.key === "Delete") remove(place.row);
    else if (e.key === "Backspace") begin(place, "");
    else if ([...e.key].length === 1 && e.key !== " ") begin(place, e.key);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  const wordsOf = (cell: Cell, column: Column) => (typeof cell.value === "number" && !column.calc && (how.unit || how.decimals !== undefined) ? figure(cell.value, how) : cell.text);

  return (
    <>
      <div className="kasten-w-table-scroll">
        <table ref={box} className={`kasten-w-table${edit ? " is-edited" : ""}`} role={edit ? "grid" : undefined} aria-label={title}>
          <thead>
            <tr>
              {columns.map((column, i) => (
                <th key={i} scope="col" className={column.numbers ? "is-number" : undefined} aria-sort={sorted?.at === i ? (sorted.down ? "descending" : "ascending") : "none"}>
                  <button type="button" title={`Sort by ${nameOf(column, i)}`} onClick={() => onSort(column)}>
                    <span>{nameOf(column, i)}</span>
                    <Icon name={sorted?.at === i && sorted.down ? "chevron-down" : "chevron-up"} className={`size-3${sorted?.at === i ? "" : " is-off"}`} />
                  </button>
                </th>
              ))}
              {edit && (
                <td className="kasten-w-table-tool">
                  <span className="sr-only">Delete</span>
                </td>
              )}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.at}>
                {columns.map((column, i) => {
                  const cell = row.cells[i]!;
                  const place = { row: row.at, column: i };
                  const inHand = typing?.row === row.at && typing.column === i;
                  const words = wordsOf(cell, column);
                  if (!edit) {
                    return (
                      <td key={i} className={column.numbers ? "is-number" : undefined} title={cell.problem} data-tip={cell.problem ? "" : undefined}>
                        {i === opensAt && row.path ? (
                          <button type="button" className="kasten-w-table-open" {...opens(row.path)}>
                            {words || "Untitled"}
                          </button>
                        ) : (
                          words
                        )}
                      </td>
                    );
                  }
                  return (
                    <td
                      key={i}
                      role="gridcell"
                      data-cell={`${row.at}:${i}`}
                      className={`${column.numbers ? "is-number" : ""}${column.calc ? " is-calc" : ""}`}
                      tabIndex={!typing && current?.row === row.at && current.column === i ? 0 : -1}
                      aria-readonly={column.calc || undefined}
                      title={cell.problem}
                      data-tip={cell.problem ? "" : undefined}
                      onFocus={(e) => e.target === e.currentTarget && setAt(place)}
                      onClick={() => !inHand && begin(place)}
                      onKeyDown={(e) => onCellKey(e, place)}
                    >
                      {inHand ? (
                        <input
                          autoFocus
                          value={typing.text}
                          aria-label={`${nameOf(column, i)}, row ${row.at + 1}`}
                          onChange={(e) => setTyping({ ...typing, text: e.target.value })}
                          onKeyDown={onFieldKey}
                          onBlur={() => {
                            if (!keep()) setAdding(false);
                          }}
                        />
                      ) : (
                        words || "\u00a0"
                      )}
                    </td>
                  );
                })}
                {edit && (
                  <td className="kasten-w-table-tool">
                    <button type="button" tabIndex={-1} aria-label={`Delete row ${row.at + 1}`} title="Delete row (Del)" onClick={() => remove(row.at)}>
                      <Icon name="trash" className="size-3.5" />
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          {totals.some((t) => t !== null) && (
            <tfoot>
              <tr>
                {columns.map((column, i) => {
                  const total = totals[i] ?? null;
                  return (
                    <td key={i} className={column.numbers ? "is-number" : undefined}>
                      {typeof total === "number" ? figure(total, how) : (total ?? (i === 0 ? "Total" : ""))}
                    </td>
                  );
                })}
                {edit && <td className="kasten-w-table-tool" />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {edit && lines.length < LIMITS.rows && (
        <button type="button" className="kasten-w-more" onClick={addRow}>
          <Icon name="plus" className="size-3.5" />
          New row
        </button>
      )}
    </>
  );
}
