import { type ClipboardEvent, type JSX, type KeyboardEvent, useRef } from "react";

import { rowsOfText, rowsOfTexts, textOfWords, textsOfRows } from "../clipboard/table.ts";
import type { Of } from "../panels/format/values.ts";
import type { EditorSession } from "../session/session.ts";
import { selectionAt } from "../table/cells.ts";

/** How the caret stands in a field: whether an arrow key would leave it. */
const atStart = (field: HTMLInputElement): boolean => field.selectionEnd === 0 || (field.selectionStart === 0 && field.selectionEnd === field.value.length);
const atEnd = (field: HTMLInputElement): boolean => field.selectionStart === field.value.length || (field.selectionStart === 0 && field.selectionEnd === field.value.length);

/**
 * The cells of a new table as fields to write in. Enter and the arrow keys go from one to the next, and rows copied from a spreadsheet fill
 * as many as they need, with new rows and columns where the table has too few.
 */
export function CellGrid({ session, table }: { session: EditorSession; table: Of<"table"> }): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const rows = rowsOfTexts(table.rows.map((row) => row.cells.map((cell) => cell.text)));

  const go = (row: number, col: number): boolean => {
    const field = root.current?.querySelector<HTMLInputElement>(`[data-cell="${row}-${col}"]`);
    field?.focus();
    field?.select();
    return field != null;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>, row: number, col: number): void => {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const field = event.currentTarget;
    const moved =
      (event.key === "Enter" && go(row + (event.shiftKey ? -1 : 1), col)) ||
      (!event.shiftKey &&
        ((event.key === "ArrowDown" && go(row + 1, col)) || (event.key === "ArrowUp" && go(row - 1, col)) || (event.key === "ArrowRight" && atEnd(field) && go(row, col + 1)) || (event.key === "ArrowLeft" && atStart(field) && go(row, col - 1))));
    if (moved) event.preventDefault();
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>, row: number, col: number): void => {
    const text = event.clipboardData.getData("text/plain");
    // One value goes where the caret is, like any words.
    if (!/[\t\n\r]/.test(text.trim())) return;
    event.preventDefault();
    session.tables.pick(selectionAt(table.id, { row, col }));
    session.tables.paste(textsOfRows(rowsOfText(text)));
  };

  return (
    <div ref={root} className="ks-mk-cells">
      <table>
        <tbody>
          {rows.map((cells, row) => (
            <tr key={row} className={row === 0 && table.headerRow ? "is-head" : undefined}>
              {cells.map((words, col) => (
                <td key={col}>
                  <input
                    type="text"
                    data-cell={`${row}-${col}`}
                    value={words}
                    aria-label={`Row ${row + 1}, column ${col + 1}`}
                    autoComplete="off"
                    onChange={(event) => session.tables.setCell(table.id, { row, col }, textOfWords(event.target.value))}
                    onKeyDown={(event) => onKeyDown(event, row, col)}
                    onPaste={(event) => onPaste(event, row, col)}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
