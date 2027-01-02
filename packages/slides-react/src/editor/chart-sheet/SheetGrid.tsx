import type { Theme } from "@kasten-slides/wasm";
import { type ClipboardEvent, type JSX, type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from "react";

import { tsvOfRows } from "../clipboard/table.ts";
import { focusIsLost } from "../focus/home.ts";
import { type ChartTable, MOST_CATEGORIES, MOST_SERIES } from "../panels/format/composites/chart-data.ts";
import { ColorPicker } from "../ui/ColorPicker.tsx";
import { Icon } from "../ui/Icon.tsx";
import { Menu, type MenuItem } from "../ui/Menu.tsx";
import { type Anchor, Popover, anchorOf, pointAnchor } from "../ui/Popover.tsx";
import { type Cell, cornersOf, isHeld, kindOf, lastCell } from "./cells.ts";
import { type ChartElement, type ChartSheet, type SheetState, isPoints, tableOf } from "./state.ts";
import "./chart-sheet.css";

const STEPS: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

/** What can be done with the row and the column of a cell. */
function lineItems(sheet: ChartSheet, table: ChartTable, { row, col }: Cell, onColour: () => void): MenuItem[] {
  const wide = table.series.length;
  const high = table.categories.length;
  const columns: MenuItem[] =
    col < 1 || col > wide
      ? []
      : [
          { id: "left", label: "Insert column left", disabled: wide >= MOST_SERIES, run: () => sheet.lines("col", "insert", col) },
          { id: "right", label: "Insert column right", disabled: wide >= MOST_SERIES, run: () => sheet.lines("col", "insert", col + 1) },
          { id: "colour", label: "Colour…", icon: "palette", run: onColour },
          { id: "remove-column", label: "Remove column", icon: "trash", disabled: wide <= 1, run: () => sheet.lines("col", "remove", col) },
        ];
  const rows: MenuItem[] =
    row < 1 || row > high
      ? []
      : [
          { id: "above", label: "Insert row above", disabled: high >= MOST_CATEGORIES, run: () => sheet.lines("row", "insert", row) },
          { id: "below", label: "Insert row below", disabled: high >= MOST_CATEGORIES, run: () => sheet.lines("row", "insert", row + 1) },
          { id: "remove-row", label: "Remove row", icon: "trash", disabled: high <= 1, run: () => sheet.lines("row", "remove", row) },
        ];
  return [...columns, ...(columns.length > 0 && rows.length > 0 ? [{ kind: "separator" } as const] : []), ...rows];
}

/** What a cell is called: by its column and its row, as they are named. */
function nameOf(table: ChartTable, { row, col }: Cell, points: boolean): string {
  const column = table.series[col - 1]?.name || `Column ${col}`;
  const line = table.categories[row - 1] || `Row ${row}`;
  if (row === 0) return col === 0 ? "Corner" : `Name of column ${col}`;
  if (col === 0) return points ? `Place of point ${row}` : `Name of row ${row}`;
  return `${column}, ${line}`;
}

/**
 * The cells. The picked one is a field with its words selected, so what is typed (or composed, or spoken) goes in their place by itself;
 * the arrow keys move until the caret is asked for with F2, Enter or a double click. It is one stop for Tab.
 */
export function SheetGrid({ sheet, state, chart, theme }: { sheet: ChartSheet; state: SheetState; chart: ChartElement; theme: Theme }): JSX.Element {
  const table = tableOf(chart);
  const points = isPoints(chart);
  const last = lastCell(table);
  const { at, to, typing } = state;
  const [from, until] = cornersOf(at, to);
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<{ cell: Cell; anchor: Anchor; colour?: boolean } | null>(null);
  const words = typing?.text ?? sheet.shown(table, at).text;

  // The picked cell has the focus when the sheet opens and while it is worked in, never when the person is somewhere else.
  useLayoutEffect(() => {
    if (sheet.takeOpening() || root.current?.contains(document.activeElement) || focusIsLost()) field.current?.focus({ preventScroll: true });
    field.current?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [sheet, at.row, at.col, state.opened]);
  // Until something is typed its words are selected, whatever put them there (an undo, a paste).
  useLayoutEffect(() => {
    if (typing === null && field.current === document.activeElement) field.current?.select();
  }, [typing === null, words, at.row, at.col]);

  const move = (rows: number, cols: number, extend = false): void => {
    const start = extend ? to : at;
    sheet.pick({ row: start.row + rows, col: start.col + cols }, extend);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.nativeEvent.isComposing) return;
    const { key, shiftKey } = event;
    const mod = event.ctrlKey || event.metaKey;
    const done = (): void => event.preventDefault();
    const step = STEPS[key];
    if (mod && !event.altKey && /^[zy]$/i.test(key)) {
      done();
      sheet.undo(key.toLowerCase() === "y" || shiftKey);
    } else if (mod && key.toLowerCase() === "a" && !typing?.caret) {
      done();
      sheet.pick({ row: 0, col: 0 });
      sheet.pick({ row: table.categories.length, col: table.series.length }, true);
    } else if (key === "Escape") {
      // The first closes the cell; the sheet hears the second.
      if (!typing) return;
      done();
      sheet.leave();
    } else if (key === "Enter") {
      done();
      if (typing) move(shiftKey ? -1 : 1, 0);
      else sheet.edit();
    } else if (key === "F2") {
      done();
      sheet.edit();
    } else if (key === "Tab") {
      const next = at.col + (shiftKey ? -1 : 1);
      const over = next < 0 ? { row: at.row - 1, col: last.col } : next > last.col ? { row: at.row + 1, col: 0 } : { row: at.row, col: next };
      // Past the ends of the grid Tab goes on to what is beside it.
      if (over.row < 0 || over.row > last.row) return;
      done();
      sheet.pick(over);
    } else if (step && !(typing?.caret && step[1] !== 0)) {
      done();
      if (!mod) move(step[0], step[1], shiftKey);
      else sheet.pick({ row: step[0] === 0 ? to.row : step[0] < 0 ? 0 : table.categories.length, col: step[1] === 0 ? to.col : step[1] < 0 ? 0 : table.series.length }, shiftKey);
    } else if (!typing && (key === "Delete" || key === "Backspace")) {
      done();
      sheet.clear();
    } else if (!typing && (key === "Home" || key === "End")) {
      done();
      sheet.pick({ row: to.row, col: key === "Home" ? 0 : table.series.length }, shiftKey);
    } else if (key === "ContextMenu" || (shiftKey && key === "F10")) {
      done();
      setMenu({ cell: at, anchor: anchorOf(event.currentTarget) });
    }
  };

  const onCopy = (event: ClipboardEvent<HTMLInputElement>): void => {
    // While something is typed the words picked in the cell are what is copied.
    if (typing) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", tsvOfRows(sheet.copied()));
    if (event.type === "cut") sheet.clear();
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>): void => {
    const text = event.clipboardData.getData("text/plain");
    const html = event.clipboardData.getData("text/html");
    // One value in a cell that is being typed in goes where the caret is.
    if (typing && !/[\t\n]/.test(text.trim())) return;
    event.preventDefault();
    sheet.paste({ text, html });
  };

  const onDown = (event: PointerEvent<HTMLElement>, cell: Cell): void => {
    if (event.button !== 0) return;
    // In the cell that is open the pointer moves the caret.
    if (typing && cell.row === at.row && cell.col === at.col) return;
    event.preventDefault();
    sheet.pick(cell, event.shiftKey);
    field.current?.focus({ preventScroll: true });
  };

  const rows = Array.from({ length: last.row + 1 }, (_, row) => Array.from({ length: last.col + 1 }, (_, col): Cell => ({ row, col })));
  return (
    <div ref={root} className="ks-chs-wrap">
      <table className="ks-chs-grid" role="grid" aria-label="Numbers" aria-rowcount={rows.length} aria-colcount={last.col + 1}>
        <tbody>
          {rows.map((cells, row) => (
            <tr key={row} role="row">
              {cells.map((cell) => {
                const { col } = cell;
                const open = row === at.row && col === at.col;
                const shown = sheet.shown(table, cell);
                const inRange = row >= from.row && row <= until.row && col >= from.col && col <= until.col;
                const kind = kindOf(cell, points);
                const headed = (row === 0) !== (col === 0) && isHeld(table, cell);
                const looks = [kind === "number" ? "is-number" : "is-word", row === 0 ? "is-top" : "", col === 0 ? "is-side" : "", inRange ? "is-picked" : "", open ? "is-open" : "", shown.odd && !(open && typing) ? "is-odd" : "", isHeld(table, cell) ? "" : "is-edge"];
                return (
                  <td
                    key={col}
                    role={row === 0 ? "columnheader" : col === 0 ? "rowheader" : "gridcell"}
                    aria-selected={inRange}
                    className={looks.filter(Boolean).join(" ")}
                    onPointerDown={(event) => onDown(event, cell)}
                    onPointerEnter={(event) => event.buttons === 1 && !typing && sheet.pick(cell, true)}
                    onDoubleClick={() => !typing && open && sheet.edit()}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      sheet.pick(cell);
                      setMenu({ cell, anchor: pointAnchor(event.clientX, event.clientY) });
                    }}
                  >
                    {open ? (
                      <input
                        ref={field}
                        className={`ks-chs-input${typing ? " is-typing" : ""}`}
                        aria-label={nameOf(table, cell, points)}
                        aria-invalid={(shown.odd && !typing) || undefined}
                        autoComplete="off"
                        spellCheck={false}
                        readOnly={kind === "corner"}
                        value={words}
                        onChange={(event) => sheet.type(event.target.value)}
                        onKeyDown={onKeyDown}
                        onCopy={onCopy}
                        onCut={onCopy}
                        onPaste={onPaste}
                        onBlur={() => sheet.leave()}
                      />
                    ) : (
                      <span className="ks-chs-words">{shown.text}</span>
                    )}
                    {headed ? (
                      <button
                        type="button"
                        className="ks-btn ks-chs-more"
                        tabIndex={-1}
                        aria-label={row === 0 ? `Column ${col} options` : `Row ${row} options`}
                        aria-haspopup="menu"
                        onPointerDown={(event) => event.stopPropagation()}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={(event) => setMenu({ cell, anchor: anchorOf(event.currentTarget) })}
                      >
                        <Icon name="chevron-down" size={12} />
                      </button>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {menu && !menu.colour ? <Menu items={lineItems(sheet, table, menu.cell, () => setMenu({ ...menu, colour: true }))} anchor={menu.anchor} label="Rows and columns" onClose={() => setMenu(null)} /> : null}
      {menu?.colour ? (
        <Popover anchor={menu.anchor} label="Colour of the column" onClose={() => setMenu(null)}>
          <ColorPicker
            theme={theme}
            value={table.series[menu.cell.col - 1]?.color ?? null}
            noneLabel="Theme colour"
            onPick={(color) => {
              sheet.colour(menu.cell.col - 1, color);
              setMenu(null);
            }}
          />
        </Popover>
      ) : null}
    </div>
  );
}
