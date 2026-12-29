// Tables on the clipboard, from spreadsheets and web pages. A table of a page
// has a header row, as many cells in every row, and one line of text in a cell.

import type { Node, Schema } from "@milkdown/kit/prose/model";

const BLOCKS = "p, div, li, h1, h2, h3, h4, h5, h6, pre, blockquote, tr";

/** A cell's paragraphs and list items as lines of one text. */
function oneText(cell: HTMLElement): void {
  const doc = cell.ownerDocument;
  for (const block of cell.querySelectorAll<HTMLElement>(BLOCKS)) {
    if (block.querySelector(BLOCKS)) continue;
    if (block.textContent!.trim() !== "" || block.querySelector("img")) block.append(doc.createElement("br"));
  }
  for (const el of [...cell.querySelectorAll("p, div, ul, ol, li, h1, h2, h3, h4, h5, h6, pre, blockquote, table, tbody, thead, tr, td, th")]) el.replaceWith(...el.childNodes);
  while (cell.lastChild && (cell.lastChild.nodeName === "BR" || (cell.lastChild.nodeType === 3 && !cell.lastChild.textContent!.trim()))) cell.lastChild.remove();
}

const rename = (cell: HTMLElement, tag: "th" | "td"): void => {
  if (cell.localName === tag) return;
  const next = cell.ownerDocument.createElement(tag);
  if (cell.style.textAlign) next.style.textAlign = cell.style.textAlign;
  next.append(...cell.childNodes);
  cell.replaceWith(next);
};

/** Makes every table one that a page can hold: spans filled up with empty cells, the first row its header. */
export function plainTables(body: HTMLElement): void {
  const doc = body.ownerDocument;
  // From the inside out: a table in a table becomes text of its cell.
  for (const table of [...body.querySelectorAll("table")].reverse()) {
    if (table.parentElement?.closest("td, th")) continue;
    const rows = [...table.rows].filter((row) => row.cells.length > 0);
    if (rows.length === 0) {
      table.remove();
      continue;
    }
    // One cell is a frame around text, as mails and documents draw boxes.
    if (rows.length === 1 && rows[0]!.cells.length === 1) {
      table.replaceWith(...rows[0]!.cells[0]!.childNodes);
      continue;
    }
    for (const row of rows) {
      for (const cell of [...row.cells]) {
        oneText(cell);
        for (let extra = Math.min(cell.colSpan, 100) - 1; extra > 0; extra--) cell.after(doc.createElement("td"));
      }
    }
    // A cell over several rows leaves its place empty in the rows below.
    rows.forEach((row, r) => {
      [...row.cells].forEach((cell, c) => {
        for (let below = 1; below < Math.min(cell.rowSpan, rows.length - r); below++) rows[r + below]!.insertBefore(doc.createElement("td"), rows[r + below]!.cells[c] ?? null);
      });
    });
    const width = Math.max(...rows.map((row) => row.cells.length));
    const clean = doc.createElement("table");
    const inner = clean.appendChild(doc.createElement("tbody"));
    rows.forEach((row, r) => {
      while (row.cells.length < width) row.append(doc.createElement("td"));
      for (const cell of [...row.cells]) {
        cell.removeAttribute("colspan");
        cell.removeAttribute("rowspan");
        rename(cell, r === 0 ? "th" : "td");
      }
      inner.append(row);
    });
    if (rows.length === 1) {
      const under = inner.appendChild(doc.createElement("tr"));
      for (let c = 0; c < width; c++) under.append(doc.createElement("td"));
    }
    table.replaceWith(clean);
  }
}

/** The cells of text a spreadsheet or a terminal lined up with tabs, or null when it is no such text. */
export function tabbedRows(text: string): string[][] | null {
  const lines = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  if (lines.length < 2 || lines.length > 5000 || !lines[0]!.includes("\t")) return null;
  const rows = lines.map((line) => line.split("\t"));
  // Lines that start with a tab all the way down are indented text, not cells.
  if (rows.some((row) => row.length !== rows[0]!.length) || rows.every((row) => row[0] === "") || rows.slice(1).every((row) => row.every((cell) => cell === ""))) return null;
  return rows.map((row) => row.map((cell) => cell.trim()));
}

/** A table of a page holding `rows`, the first as its header; every cell is plain text. */
export function tableOf(schema: Schema, rows: string[][]): Node {
  const { table, table_header_row, table_header, table_row, table_cell, paragraph } = schema.nodes;
  const line = (text: string) => paragraph!.create(null, text ? schema.text(text) : null);
  const [head, ...rest] = rows;
  return table!.create(null, [table_header_row!.create(null, head!.map((text) => table_header!.create({ alignment: null }, line(text)))), ...rest.map((row) => table_row!.create(null, row.map((text) => table_cell!.create({ alignment: null }, line(text)))))]);
}
