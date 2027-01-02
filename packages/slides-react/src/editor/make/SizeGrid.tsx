import { type JSX, type KeyboardEvent, useRef, useState } from "react";

const MOST = 8;
const CELLS = Array.from({ length: MOST * MOST }, (_, i) => ({ row: Math.floor(i / MOST) + 1, column: (i % MOST) + 1 }));
const STEPS: Record<string, readonly [number, number]> = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };

const within = (n: number): number => Math.min(MOST, Math.max(1, n));

interface Props {
  rows: number;
  columns: number;
  onPick(rows: number, columns: number): void;
}

/** A grid to sweep out the size of a table with the pointer, or with the arrow keys, which change it at each step. */
export function SizeGrid({ rows, columns, onPick }: Props): JSX.Element {
  const grid = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState<{ row: number; column: number } | null>(null);
  const shown = over ?? { row: rows, column: columns };
  const at = { row: within(rows), column: within(columns) };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const next = { row: within(at.row + step[0]), column: within(at.column + step[1]) };
    setOver(null);
    onPick(next.row, next.column);
    grid.current?.querySelector<HTMLElement>(`[data-cell="${next.row}-${next.column}"]`)?.focus();
  };

  return (
    <div className="ks-mk-size">
      <div ref={grid} className="ks-mk-grid" role="group" aria-label="Table size" onKeyDown={onKeyDown} onMouseLeave={() => setOver(null)}>
        {CELLS.map(({ row, column }) => (
          <button
            key={`${row}-${column}`}
            type="button"
            data-choice=""
            data-cell={`${row}-${column}`}
            {...(row === at.row && column === at.column ? { "data-autofocus": "" } : {})}
            className={`ks-mk-cell${row <= shown.row && column <= shown.column ? " is-in" : ""}`}
            tabIndex={row === at.row && column === at.column ? 0 : -1}
            aria-label={`${column} ${column === 1 ? "column" : "columns"} by ${row} ${row === 1 ? "row" : "rows"}`}
            onMouseEnter={() => setOver({ row, column })}
            onClick={() => onPick(row, column)}
          />
        ))}
      </div>
      <p className="ks-mk-says" role="status">
        {shown.column} × {shown.row}
      </p>
    </div>
  );
}
