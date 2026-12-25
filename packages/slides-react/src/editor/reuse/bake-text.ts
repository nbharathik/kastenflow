// Words and tables that keep their look in a deck of another theme: what they took from their theme is written on them.

import type { CellBorders, Fill, Paragraph, Run, Stroke, TableCell, TableEl, Text, Theme, VAlign } from "@kasten-slides/wasm";

import { cellInsets, cellStyleOf, cellValignOf, lookAt } from "../../render/table-style.ts";
import { drawnTable } from "../../render/table-fit.ts";
import { boldText, dressedText, figuresText } from "../../render/text-props.ts";
import { DEFAULT_LINE_SPACING } from "../../text/metrics.ts";
import { EMPTY_RUN, resolveAlign, resolveStyle, textStyleOf } from "../../text/text-style.ts";
import { hexOf } from "../../theme/index.ts";
import type { Box } from "../session/types.ts";

/** The family a font is in this theme: a run names a role (`heading`) or a family. */
const familyOf = (theme: Theme, font: string): string => (font === "heading" || font === "body" || font === "code" ? theme.fonts[font].family : font);

/** The `#rrggbb` a colour is in this theme; the theme's text colour for a value that is none, as it is drawn. */
export const inkOf = (theme: Theme, color: string): string => hexOf(theme, color) ?? hexOf(theme, "text1") ?? "#000000";

function bakeRun(theme: Theme, base: string, paragraph: Paragraph, run: Run): Run {
  const style = textStyleOf(theme, base, paragraph);
  const look = resolveStyle(theme, base, paragraph, run);
  const spacing = run.spacing ?? (style.tracking ? Math.round(style.tracking * look.size * 100) / 100 : undefined);
  return {
    ...run,
    size: look.size,
    color: inkOf(theme, look.color),
    font: familyOf(theme, look.font),
    ...(look.bold ? { b: true } : {}),
    // A formula is slanted by what it is, not by its theme.
    ...(run.i || style.italic ? { i: true } : {}),
    ...(run.highlight ? { highlight: inkOf(theme, run.highlight) } : {}),
    ...(spacing !== undefined ? { spacing } : {}),
  };
}

function bakeParagraph(theme: Theme, base: string, paragraph: Paragraph): Paragraph {
  const style = textStyleOf(theme, base, paragraph);
  const { style: _named, ...own } = paragraph;
  // A paragraph with no words is as tall as the mark it holds.
  const runs = (paragraph.runs.length > 0 ? paragraph.runs : [EMPTY_RUN]).map((run) => bakeRun(theme, base, paragraph, run));
  const marker = paragraph.bulletColor ?? style.bulletColor;
  return {
    ...own,
    runs,
    align: resolveAlign(theme, base, paragraph),
    lineSpacing: paragraph.lineSpacing ?? style.lineSpacing ?? DEFAULT_LINE_SPACING,
    spaceBefore: paragraph.spaceBefore ?? style.spaceBefore ?? 0,
    spaceAfter: paragraph.spaceAfter ?? style.spaceAfter ?? 0,
    ...(paragraph.list ? { bulletColor: marker ? inkOf(theme, marker) : (runs.find((run) => run.t !== "") ?? runs[0])!.color! } : {}),
    ...(paragraph.list === "bullet" ? { bulletSize: paragraph.bulletSize ?? style.bulletSize ?? 1 } : {}),
  };
}

/** A text with everything it took from the theme (the style `base` of its box) written on its paragraphs and runs. */
export const bakeText = (theme: Theme, base: string, text: Text, valign: VAlign): Text => ({
  ...text,
  valign: text.valign ?? valign,
  paragraphs: text.paragraphs.map((paragraph) => bakeParagraph(theme, base, paragraph)),
});

const CLEAR: Fill = { color: "#ffffff", alpha: 0 };
const NO_LINE: Stroke = { color: "#000000", width: 0 };
const SIDES = ["top", "right", "bottom", "left"] as const;

/** A table with the look its style and its theme give each cell written on the cell: the same table, of no style. */
export function bakeTable(theme: Theme, table: TableEl, box: Box): TableEl {
  const layout = drawnTable(theme, table, box.w, box.h);
  const base = cellStyleOf(theme);
  const baked = new Map<TableCell, TableCell>();
  for (const laid of layout.cells.flat()) {
    const { cell } = laid;
    const look = lookAt(theme, table, layout, laid);
    const dressed = look ? dressedText(cell.text, laid.header || look.bold, look.text) : laid.header ? boldText(cell.text) : cell.text;
    const text = layout.figures[laid.col] && laid.colSpan === 1 ? figuresText(dressed) : dressed;
    const grid: Stroke = { color: "text2", width: 1, alpha: 0.3 };
    const borders: CellBorders = {};
    for (const side of SIDES) borders[side] = cell.borders?.[side] ?? (look ? (look[side] ?? NO_LINE) : grid);
    baked.set(cell, {
      ...cell,
      text: { ...bakeText(theme, base, text, cellValignOf(theme)), insets: cellInsets(look, cell) },
      fill: cell.fill ?? look?.fill ?? CLEAR,
      borders,
    });
  }
  const { tableStyle: _look, ...own } = table;
  return { ...own, rows: table.rows.map((row, r) => ({ ...row, ...(layout.rows[r] ? { height: layout.rows[r] } : {}), cells: row.cells.map((cell) => baked.get(cell) ?? cell) })) };
}
