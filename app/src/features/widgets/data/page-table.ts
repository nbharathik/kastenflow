// A table of the page as rows of words, for a chart or a table that shows it.

import { isDelimiterRow, splitRow } from "../../pages/editor/tables/cells";

export interface PageTable {
  columns: string[];
  rows: string[][];
}

const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
const FENCE = /^(?:[ \t]*(?:>|[-*+]|\d+[.)])[ \t]*)*[ \t]*(`{3,}|~{3,})(.*)$/;

interface Found extends PageTable {
  /** The headings it stands under, the nearest last. */
  under: string[];
}

/** Cells hold inline Markdown; a chart and a sum want the words. */
export function plainWords(cell: string): string {
  // What is escaped, and what is code, is kept as it is while the marks go.
  const kept: string[] = [];
  const keep = (text: string) => `\uE000${kept.push(text) - 1}\uE001`;
  return cell
    .replace(/\\\|/g, "|")
    .replace(/(`+)(.+?)\1(?!`)/g, (_, _ticks, code: string) => keep(code.trim()))
    .replace(/\\([!-/:-@[-`{-~])/g, (_, sign: string) => keep(sign))
    .replace(/!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_, title: string, alias?: string) => alias ?? title)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/(\*\*|__|~~|==)(?=\S)(.+?)(?<=\S)\1/g, "$2")
    .replace(/(?<![\p{L}\p{N}*])\*(?=\S)([^*]+?)(?<=\S)\*(?![\p{L}\p{N}*])/gu, "$1")
    .replace(/(?<![\p{L}\p{N}_])_(?=\S)([^_]+?)(?<=\S)_(?![\p{L}\p{N}_])/gu, "$1")
    .replace(/&nbsp;/g, " ")
    .replace(/\uE000(\d+)\uE001/g, (_, at: string) => kept[Number(at)]!)
    .replace(/\s+/g, " ")
    .trim();
}

function tablesIn(body: string): Found[] {
  const lines = body.split(/\r\n|\r|\n/);
  const tables: Found[] = [];
  let headings: { level: number; text: string }[] = [];
  let fence: string | null = null;
  const enter = (level: number, text: string) => (headings = [...headings.filter((h) => h.level < level), { level, text: plainWords(text) }]);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const mark = FENCE.exec(line);
    if (fence !== null) {
      if (mark && mark[1]![0] === fence[0] && mark[1]!.length >= fence.length && mark[2]!.trim() === "") fence = null;
      continue;
    }
    if (mark && !(mark[1]![0] === "`" && mark[2]!.includes("`"))) {
      fence = mark[1]!;
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      enter(heading[1]!.length, heading[2] ?? "");
      continue;
    }
    const next = lines[i + 1];
    if (next === undefined || !line.trim()) continue;
    if (/^ {0,3}(=+|-+)[ \t]*$/.test(next) && !/^ {0,3}(?:[-*+>]|\d+[.)])[ \t]/.test(line) && !line.includes("|")) {
      enter(next.trim()[0] === "=" ? 1 : 2, line);
      i++;
      continue;
    }
    if (/^(?: {4}|\t)/.test(line) || !line.includes("|") || !isDelimiterRow(next)) continue;
    const columns = splitRow(line).cells.map((c) => plainWords(c.text));
    if (splitRow(next).cells.length !== columns.length) continue;
    const rows: string[][] = [];
    for (i += 2; i < lines.length; i++) {
      const row = lines[i]!;
      if (!row.trim() || HEADING.test(row) || FENCE.test(row) || /^ {0,3}>/.test(row)) break;
      const cells = splitRow(row).cells.map((c) => plainWords(c.text));
      rows.push(columns.map((_, at) => cells[at] ?? ""));
    }
    // The line that ended the table is looked at again.
    i--;
    tables.push({ columns, rows, under: headings.map((h) => h.text) });
  }
  return tables;
}

/** The first table under the heading called `which`, or the table of that number, from 1. Null when there is none. */
export function tableAt(body: string, which: string): PageTable | null {
  const name = which.trim().replace(/^#+\s*/, "").toLowerCase();
  if (!name) return null;
  const tables = tablesIn(body);
  const found = (/^\d+$/.test(name) ? tables[Number(name) - 1] : undefined) ?? tables.find((t) => t.under.some((h) => h.toLowerCase() === name));
  return found ? { columns: found.columns, rows: found.rows } : null;
}
