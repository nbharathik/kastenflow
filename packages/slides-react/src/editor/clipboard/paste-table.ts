// The table that the clipboard holds, when a table is what it holds: cells of a spreadsheet, a table of a web page, rows of text with tabs
// between them, or a table written in Markdown. Cells copied from a table of Kasten keep their looks; anything else gives its words.

import type { Text } from "@kasten-slides/wasm";

import type { ClipContents } from "./format.ts";
import { MOST_ON_SLIDE, newTableFrom, rowsOfTexts, textsOfRows } from "./table.ts";

/** Cells with more words than this are the parts of a page laid out in a table, not a table of facts. */
const LONGEST_CELL = 400;

/** A table written in Markdown: a row of names, the line of dashes, and the rows. */
function rowsOfMarkdown(text: string): string[][] | null {
  const lines = text.trim().split(/\r?\n/).map((line) => line.trim());
  if (lines.length < 2 || lines.length > MOST_ON_SLIDE.rows + 1 || !lines.every((line) => line.includes("|")) || !/^\|?(\s*:?-+:?\s*\|)+\s*(:?-+:?)?\s*$/.test(lines[1] ?? "")) return null;
  const cells = (line: string): string[] =>
    line
      .replace(/^\||\|$/g, "")
      .split(/(?<!\\)\|/)
      .map((cell) => cell.trim().replaceAll("\\|", "|").replace(/^(\*\*|__|`)(.*)\1$/, "$2"));
  const rows = lines.filter((_, at) => at !== 1).map(cells);
  const width = Math.max(...rows.map((row) => row.length));
  if (width < 2 || width > MOST_ON_SLIDE.columns) return null;
  return rows.map((row) => Array.from({ length: width }, (_, at) => row[at] ?? ""));
}

/** The cells of that table; null for words, for a page laid out in a table, and for one that is too large for a slide. */
export function tableOf(contents: Pick<ClipContents, "html" | "text">): Text[][] | null {
  const written = rowsOfMarkdown(contents.text);
  const cells = newTableFrom(contents) ?? (written && textsOfRows(written));
  return cells && rowsOfTexts(cells).every((row) => row.every((cell) => cell.length <= LONGEST_CELL)) ? cells : null;
}
