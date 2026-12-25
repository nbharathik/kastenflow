import { type JSX, type KeyboardEvent, useRef, useState } from "react";

import { selectionAt } from "../table/cells.ts";
import { insertTable } from "../table/new-table.ts";
import { TextButton } from "../ui/Button.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import type { DialogProps } from "./types.ts";
import "./dialogs.css";

const SIZE = 8;
/** The size the grid starts at, which Enter takes: a heading row and column with two of each to fill. */
const START = { row: 3, column: 3 };

const cells = Array.from({ length: SIZE * SIZE }, (_, i) => ({ row: Math.floor(i / SIZE) + 1, column: (i % SIZE) + 1 }));

/**
 * A grid to sweep out the size of a table with the pointer or the arrow keys. Picking a cell puts the table on the slide, in an empty slot
 * or the free place, and opens its first cell to write in.
 */
export function TableDialog({ session, onClose }: DialogProps): JSX.Element {
  const [size, setSize] = useState(START);
  const grid = useRef<HTMLDivElement>(null);

  const insert = (rows: number, columns: number) => {
    const id = insertTable(session, { rows, columns });
    onClose();
    if (id) session.startEditingCell(selectionAt(id, { row: 0, col: 0 }));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const move = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[event.key];
    if (!move) return;
    event.preventDefault();
    const row = Math.min(SIZE, Math.max(1, size.row + (move[0] ?? 0)));
    const column = Math.min(SIZE, Math.max(1, size.column + (move[1] ?? 0)));
    setSize({ row, column });
    grid.current?.querySelector<HTMLElement>(`[data-cell="${row}-${column}"]`)?.focus();
  };

  return (
    <Dialog title="Insert table" width={300} onClose={onClose} footer={<TextButton onClick={onClose}>Cancel</TextButton>}>
      <div ref={grid} className="ks-dg-grid" role="group" aria-label="Table size" onKeyDown={onKeyDown}>
        {cells.map(({ row, column }) => (
          <button
            key={`${row}-${column}`}
            type="button"
            data-cell={`${row}-${column}`}
            {...(row === START.row && column === START.column ? { "data-autofocus": "" } : {})}
            className={`ks-dg-cell${row <= size.row && column <= size.column ? " is-in" : ""}`}
            tabIndex={row === size.row && column === size.column ? 0 : -1}
            aria-label={`${column} ${column === 1 ? "column" : "columns"} by ${row} ${row === 1 ? "row" : "rows"}`}
            onMouseEnter={() => setSize({ row, column })}
            onFocus={() => setSize({ row, column })}
            onClick={() => insert(row, column)}
          />
        ))}
      </div>
      <p className="ks-dg-size" role="status">
        {size.column} × {size.row}
      </p>
    </Dialog>
  );
}
