import type { Text } from "@kasten-slides/wasm";
import { type JSX, useRef } from "react";

import { TABLE_STYLES } from "../../render/table-style.ts";
import { table as emptyTable } from "../factory.ts";
import { useImageUrl } from "../filmstrip/SlideThumb.tsx";
import { insertPlaced } from "../insert-composite.ts";
import { Swatch, TableParts } from "../panels/format/TableStyleGallery.tsx";
import { type Of, json } from "../panels/format/values.ts";
import { patchEach } from "../panels/format/write.ts";
import type { EditorSession } from "../session/session.ts";
import { wordsOfCell } from "../clipboard/table.ts";
import { selectionAt } from "../table/cells.ts";
import { fittedTable, startSize, tableHow } from "../table/new-table.ts";
import { Toggle } from "../ui/Fields.tsx";
import { useEditor } from "../useEditor.ts";
import { CellGrid } from "./CellGrid.tsx";
import { type Draft, madeIn, openDraft, takenFrom, useDraft } from "./draft.ts";
import { MakeWindow, Part } from "./MakeWindow.tsx";
import { Preview } from "./Preview.tsx";
import { SizeGrid } from "./SizeGrid.tsx";
import { standing } from "./standing.ts";
import { Tiles } from "./Tiles.tsx";

/** What a table starts out as: a heading row and column with two of each to fill. */
const START = { rows: 3, columns: 3 };
const STYLES = [{ id: "none", label: "No style" }, ...TABLE_STYLES.map(({ id, label }) => ({ id, label }))];

const isBlank = (table: Of<"table">): boolean => table.rows.every((row) => row.cells.every((cell) => wordsOfCell(cell.text).trim() === ""));

/** A table: its look, how big it is, and what its cells say. */
export function MakeTable({ session, onClose }: { session: EditorSession; onClose(): void }): JSX.Element | null {
  const draft = useDraft(session, () => {
    const size = startSize(session.deck.size, START.rows, START.columns);
    return openDraft(session, emptyTable(START.rows, START.columns, { x: 0, y: 0, ...size }), size);
  });
  return draft && <Making session={session} draft={draft} onClose={onClose} />;
}

function Making({ session, draft, onClose }: { session: EditorSession; draft: Draft; onClose(): void }): JSX.Element | null {
  const inner = draft.session;
  const { deck } = useEditor(inner);
  const imageUrl = useImageUrl(session);
  /** What was ever written, by its place: a line that is taken away and comes back has its words again. */
  const written = useRef<Text[][]>([]);
  const made = madeIn(draft);
  if (made?.type !== "table") return null;
  const [rows, columns] = [made.rows.length, made.columns.length];
  const fitted = fittedTable(session, made);
  const shown = standing(session, fitted.element, fitted.size, tableHow(rows, columns));

  const resize = (high: number, wide: number): void => {
    made.rows.forEach((row, r) => row.cells.forEach((cell, c) => ((written.current[r] ??= [])[c] = cell.text)));
    const next = emptyTable(high, wide, { x: 0, y: 0, ...startSize(deck.size, high, wide) }) as Of<"table">;
    next.rows.forEach((row, r) => row.cells.forEach((cell, c) => (cell.text = written.current[r]?.[c] ?? cell.text)));
    patchEach(inner, [made], () => ({ columns: json(next.columns), rows: json(next.rows) }));
  };

  const insert = (): void => {
    const element = takenFrom(draft);
    onClose();
    if (element?.type !== "table") return;
    const now = fittedTable(session, element);
    const id = insertPlaced(session, now.element, now.size, tableHow(element.rows.length, element.columns.length));
    // An empty one opens its first cell, to be written in on the slide.
    if (id && isBlank(element)) session.startEditingCell(selectionAt(id, { row: 0, col: 0 }));
  };

  return (
    <MakeWindow
      title="Insert a table"
      choices={<Tiles label="Table style" named={false} value={made.tableStyle?.preset ?? "none"} tiles={STYLES.map(({ id, label }) => ({ id, label, picture: <Swatch session={inner} preset={id} /> }))} onPick={(preset) => inner.aids.setTableStyle(inner.slide.id, made.id, { preset })} />}
      preview={<Preview deck={deck} slide={{ ...inner.slide, elements: [shown.element] }} box={shown.box} label="The table as it will look on the slide" imageUrl={imageUrl} />}
      onInsert={insert}
      onClose={onClose}
    >
      <Part title="Size">
        <div className="ks-mk-beside">
          <SizeGrid rows={rows} columns={columns} onPick={resize} />
          <div className="ks-mk-toggles">
            <Toggle label="Header row" on={Boolean(made.headerRow)} onChange={(on) => patchEach(inner, [made], () => ({ headerRow: on }))} />
            <TableParts session={inner} tables={[made]} />
          </div>
        </div>
      </Part>
      <Part title="Words">
        <CellGrid session={inner} table={made} />
        <p className="ks-mk-says">Write here or later on the slide. Cells pasted from a spreadsheet fill as many as they need.</p>
      </Part>
    </MakeWindow>
  );
}
