// The rows of cells in what is pasted into the numbers of a chart: a table from a web page or a spreadsheet (HTML), a Markdown table,
// cells separated by tabs, or CSV.

import { pageBlocks } from "@kasten-slides/wasm";

import { parseDelimited, rowsOfHtml, rowsOfText } from "../clipboard/table.ts";
import { numberOf } from "../panels/format/composites/chart-data.ts";

/** The tables of some Markdown as rows of words, in order. The words are what a reader sees, without marks. */
export function tablesOfMarkdown(markdown: string): string[][][] {
  return pageBlocks(markdown).flatMap((block) => (block.type === "table" ? [block.rows.map((row) => row.map((runs) => runs.map((run) => run.t).join("").replace(/\s+/g, " ").trim()))] : []));
}

/** The line under the names of a Markdown table: dashes between bars. */
const RULE = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/m;

/** Rows of a file separated by semicolons, where a comma is the decimal point; null when the text is no such file. */
function semicolons(text: string): string[][] | null {
  if (text.includes("\t") || !text.includes(";")) return null;
  const rows = parseDelimited(text.trimEnd(), ";");
  const width = rows[0]?.length ?? 0;
  if (rows.length < 2 || width < 2 || rows.some((row) => row.length !== width)) return null;
  return rows.map((row) => row.map((cell) => (/^\s*[-+]?\d+,\d+\s*$/.test(cell) ? String(numberOf(cell, ";")) : cell)));
}

/** The rows of cells on the clipboard; none when it holds no words. */
export function rowsOfPaste({ text, html }: { text: string; html: string }): string[][] {
  const table = rowsOfHtml(html);
  if (table && table.length > 0) return table;
  if (RULE.test(text)) {
    const [first] = tablesOfMarkdown(text);
    if (first) return first;
  }
  return semicolons(text) ?? rowsOfText(text);
}
