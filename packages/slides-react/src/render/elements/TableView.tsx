import type { JSX } from "react";

import { colorOf } from "../../theme/index.ts";
import type { ViewProps } from "../context.ts";
import { cellBorders } from "../table-borders.ts";
import { drawnTable } from "../table-fit.ts";
import { cellInsets, cellStyleOf, cellValignOf, lookAt } from "../table-style.ts";
import { boldText, dressedText, figuresText } from "../text-props.ts";
import { TextArea } from "./TextArea.tsx";
import { Upright } from "./Upright.tsx";

/** How the thin lines between cells are drawn: the theme's second text colour, faded. */
const GRID_ALPHA = 0.3;

/** A table drawn as an HTML table that fills its box; the words in each cell are set by the text module. */
export function TableView({ element, box, cx, hideText, hideCell }: ViewProps<"table">): JSX.Element {
  const { theme } = cx;
  const layout = drawnTable(theme, element, box.w, box.h);
  const base = cellStyleOf(theme);
  const grid = colorOf(theme, "text2", GRID_ALPHA);
  // Side by side with the lines a cell names itself, so that a line which goes leaves the thin grid behind.
  const gridColors = { borderTopColor: grid, borderRightColor: grid, borderBottomColor: grid, borderLeftColor: grid };
  const table = (
    <table className="ks-table" style={{ width: box.w, height: layout.rows.reduce((total, height) => total + height, 0) }}>
      <colgroup>
        {layout.columns.map((width, at) => (
          <col key={at} style={{ width }} />
        ))}
      </colgroup>
      <tbody>
        {layout.cells.map((cells, r) => (
          <tr key={r} style={{ height: layout.rows[r] }}>
            {cells.map((laid) => {
              // What the table's style makes of this cell; the cell's own fill and lines win over it.
              const look = lookAt(theme, element, layout, laid);
              const fill = laid.cell.fill ?? look?.fill;
              const dressed = look ? dressedText(laid.cell.text, laid.header || look.bold, look.text) : laid.header ? boldText(laid.cell.text) : laid.cell.text;
              const text = layout.figures[laid.col] && laid.colSpan === 1 ? figuresText(dressed) : dressed;
              return (
                <td
                  key={laid.col}
                  colSpan={laid.colSpan}
                  rowSpan={laid.rowSpan}
                  style={{ ...gridColors, background: fill ? colorOf(theme, fill.color, fill.alpha) : undefined, ...cellBorders(theme, look, laid.cell.borders) }}
                >
                  {!hideText && !(hideCell && hideCell.row === laid.row && hideCell.col === laid.col) && (
                    <TextArea cx={cx} text={{ ...text, insets: cellInsets(look, laid.cell) }} baseStyle={base} width={laid.width} height={laid.height} valign={laid.cell.text.valign ?? cellValignOf(theme)} />
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
  // A table is never mirrored: what its box is flipped by is undone.
  return element.flipH || element.flipV ? (
    <Upright flipH={element.flipH} flipV={element.flipV}>
      {table}
    </Upright>
  ) : (
    table
  );
}
