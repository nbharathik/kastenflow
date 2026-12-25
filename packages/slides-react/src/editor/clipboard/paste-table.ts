// A table pasted on a slide: cells copied from a spreadsheet, a table of a web page, rows of text with tabs between them, or a table
// written in Markdown. Cells copied from a table of Kasten keep their looks; anything else gives its words, and the deck gives the look.

import type { Element, Text } from "@kasten-slides/wasm";

import { MOST_COLUMNS, MOST_PLACES } from "../../render/table-layout.ts";
import { type InsertHow, insertPlaced } from "../insert-composite.ts";
import type { EditorSession } from "../session/session.ts";
import type { ClipContents } from "./format.ts";
import { parseDelimited, rowsOfHtml, rowsOfTexts, textsOfHtml, textsOfRows } from "./table.ts";

/** Cells with more words than this are the parts of a page laid out in a table, not a table of facts. */
const LONGEST_CELL = 400;
/** How tall a row starts, how wide a letter of a column is counted, and the least and the most of a column, in slide units. */
const ROW = 44;
const LETTER = 11;
const COLUMN = { least: 72, most: 280, room: 28 };
/** The least a table is made in a small place: a line of words to a row. */
const LEAST = { w: 48, h: 24 };

const words = (text: string): string => text.replace(/\s+/g, "");

/** The table of some HTML when it is all there is in it, so a page copied with a table among its words stays words. */
function tableAlone(html: string): string[][] | null {
  if (!/<table[\s>]/i.test(html)) return null;
  const page = new DOMParser().parseFromString(html, "text/html");
  page.querySelectorAll("script, style, template").forEach((node) => node.remove());
  const tables = page.querySelectorAll("table");
  if (tables.length !== 1 || words(page.body.textContent ?? "") !== words(tables[0]?.textContent ?? "")) return null;
  return rowsOfHtml(html);
}

/** Rows of text with a tab between the cells: as many in every row, and something in the first column (else it is an outline). */
function rowsOfTabs(text: string): string[][] | null {
  if (!text.includes("\t")) return null;
  const rows = parseDelimited(text.replace(/[\r\n]+$/, ""), "\t");
  const width = rows[0]?.length ?? 0;
  return rows.length > 1 && width > 1 && rows.every((row) => row.length === width) && rows.some((row) => row[0]?.trim() !== "") ? rows : null;
}

/** A table written in Markdown: a row of names, the line of dashes, and the rows. */
function rowsOfMarkdown(text: string): string[][] | null {
  const lines = text.trim().split(/\r?\n/).map((line) => line.trim());
  if (lines.length < 2 || !lines.every((line) => line.includes("|")) || !/^\|?(\s*:?-+:?\s*\|)+\s*(:?-+:?)?\s*$/.test(lines[1] ?? "")) return null;
  const cells = (line: string): string[] =>
    line
      .replace(/^\||\|$/g, "")
      .split(/(?<!\\)\|/)
      .map((cell) => cell.trim().replaceAll("\\|", "|").replace(/^(\*\*|__|`)(.*)\1$/, "$2"));
  return lines.filter((_, at) => at !== 1).map(cells);
}

/** The rows of the table that the clipboard holds, when a table is what it holds: two columns or more, none of them a page of words. */
export function tableOf(contents: Pick<ClipContents, "html" | "text">): Text[][] | null {
  const own = textsOfHtml(contents.html);
  const rows = own ? rowsOfTexts(own) : (tableAlone(contents.html) ?? rowsOfTabs(contents.text) ?? rowsOfMarkdown(contents.text));
  const width = Math.max(0, ...(rows ?? []).map((row) => row.length));
  if (!rows || width < 2 || width > MOST_COLUMNS || rows.length * width > MOST_PLACES) return null;
  if (rows.some((row) => row.some((cell) => cell.length > LONGEST_CELL)) || rows.every((row) => row.every((cell) => cell.trim() === ""))) return null;
  const texts = own ?? textsOfRows(rows);
  return texts.map((row) => Array.from({ length: width }, (_, at) => row[at] ?? { paragraphs: [{ runs: [{ t: "" }] }] }));
}

const isFigure = (text: string): boolean => /\d/.test(text) && /^[\s\d.,%+\-−()€$£¥]+$/.test(text);

/** Whether the first row names the columns: words in every place of it (but the corner), none of them a figure. */
const hasHeader = (rows: readonly (readonly string[])[]): boolean => rows.length > 1 && (rows[0] ?? []).every((cell, at) => (at === 0 || cell.trim() !== "") && !isFigure(cell));

/** Puts the table on the slide, in an empty slot or the free place (or at the pointer), with columns as wide as their words ask. One step of undo. */
export function insertTable(session: EditorSession, texts: readonly (readonly Text[])[], how: Pick<InsertHow, "at"> = {}): string | undefined {
  const rows = rowsOfTexts(texts);
  const columns = (rows[0] ?? []).map((_, at) => {
    const longest = Math.max(...rows.map((row) => Math.max(...(row[at] ?? "").split("\n").map((line) => line.length))));
    return Math.min(COLUMN.most, Math.max(COLUMN.least, longest * LETTER + COLUMN.room));
  });
  const slide = session.deck.size;
  const size = { w: Math.min(slide.w * 0.9, columns.reduce((sum, w) => sum + w, 0)), h: Math.min(slide.h * 0.8, rows.length * ROW) };
  const element = {
    type: "table",
    id: "",
    x: 0,
    y: 0,
    ...size,
    columns,
    rows: texts.map((row) => ({ height: size.h / rows.length, cells: row.map((text) => ({ text })) })),
    headerRow: hasHeader(rows),
  } as Element;
  return insertPlaced(session, element, size, { slots: "block", fit: "wide", least: { w: columns.length * LEAST.w, h: rows.length * LEAST.h }, at: how.at });
}
