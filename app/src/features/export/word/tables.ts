// Tables of Word: their columns, their cells, and how wide a column has to be for what it holds.

import { el, val } from "./xml";

/** Shares of `width` as whole numbers that add up to it. */
export function gridOf(shares: readonly number[], width: number): number[] {
  const all = shares.reduce((sum, share) => sum + share, 0) || 1;
  const out = shares.map((share) => Math.floor((share / all) * width));
  if (out.length > 0) out[out.length - 1]! += width - out.reduce((sum, w) => sum + w, 0);
  return out;
}

/** The size of the text, in points, that lets a table with many columns stay on the paper; null for the usual one. */
export const tableSize = (columns: number): number | null => (columns > 14 ? 6 : columns > 9 ? 7.5 : columns > 6 ? 9 : null);

/** The widths of a table's columns: each long word whole where there is room, and the rest shared by how much text a column holds. */
export function tableWidths(rows: readonly (readonly string[])[], columns: number, width: number, points: number): number[] {
  // Half the height of the letters is about the width of one; the rest is the space beside the words.
  const letter = points * 20 * 0.54;
  const beside = 240;
  const floors: number[] = [];
  const wants: number[] = [];
  for (let i = 0; i < columns; i++) {
    let word = 3;
    let text = 3;
    for (const row of rows) {
      const cell = row[i] ?? "";
      text = Math.max(text, Math.min(cell.length, 90));
      for (const part of cell.split(/[\s/-]+/)) word = Math.max(word, Math.min(part.length, 24));
    }
    floors.push(word * letter + beside);
    wants.push(text * letter + beside);
  }
  const sum = (list: readonly number[]) => list.reduce((all, one) => all + one, 0);
  if (sum(wants) <= width) return gridOf(wants, width);
  const spare = width - sum(floors);
  if (spare <= 0) return gridOf(floors, width);
  const more = wants.map((want, i) => want - floors[i]!);
  return gridOf(floors.map((floor, i) => floor + (spare * more[i]!) / (sum(more) || 1)), width);
}

interface Cell {
  fill?: string;
  /** Above, right, below and left, in twentieths of a point. */
  pad?: [number, number, number, number];
  /** Its borders, as XML. */
  more?: string;
}

/** A cell; `inside` ends with a paragraph. */
export function cellOf(width: number, inside: string, { fill, pad, more = "" }: Cell): string {
  const sides = pad ? el("w:tcMar", null, [["w:top", pad[0]], ["w:left", pad[3]], ["w:bottom", pad[2]], ["w:right", pad[1]]].map(([side, w]) => el(String(side), { "w:w": w, "w:type": "dxa" })).join("")) : "";
  return el("w:tc", null, el("w:tcPr", null, el("w:tcW", { "w:w": width, "w:type": "dxa" }) + more + (fill ? el("w:shd", { "w:val": "clear", "w:color": "auto", "w:fill": fill }) : "") + sides) + inside);
}

/** A table of ready cells. With `head` its first row is one, and stands again on every page the table goes on to. */
export function tableOf(widths: readonly number[], left: number, rows: readonly (readonly string[])[], { style, head = false, right = false }: { style?: string; head?: boolean; right?: boolean } = {}): string {
  const about =
    (style ? val("w:tblStyle", style) : "") +
    (right ? "<w:bidiVisual/>" : "") +
    el("w:tblW", { "w:w": widths.reduce((sum, w) => sum + w, 0), "w:type": "dxa" }) +
    el("w:tblInd", { "w:w": left, "w:type": "dxa" }) +
    el("w:tblLayout", { "w:type": "fixed" }) +
    el("w:tblLook", { "w:val": head ? "0420" : "0400", "w:firstRow": head ? 1 : 0, "w:lastRow": 0, "w:firstColumn": 0, "w:lastColumn": 0, "w:noHBand": 0, "w:noVBand": 1 });
  const grid = el("w:tblGrid", null, widths.map((w) => el("w:gridCol", { "w:w": w })).join(""));
  // A row with little in it is not cut in two by the end of a page.
  const lines = rows.map((cells, i) => el("w:tr", null, (head ? el("w:trPr", null, `<w:cantSplit/>${i === 0 ? "<w:tblHeader/>" : ""}`) : "") + cells.join("")));
  return el("w:tbl", null, el("w:tblPr", null, about) + grid + lines.join(""));
}
