// The tables of a page, read from its Markdown as the editor reads them: rows are split at pipes that are not escaped, and what stands
// in code is no table. The cells come out as they read on the page, without the marks for bold, links and the like.

import { type Inline, parseInline } from "../../chat/markdown/inline";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";

export interface PageTable {
  /** Its place among the page's tables, from 0. */
  index: number;
  /** The heading above it, as it reads; none where the page has none before it. */
  heading?: string;
  header: string[];
  rows: string[][];
}

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const HEADING = /^ {0,3}#{1,6}[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const RULE_CELL = /^:?-+:?$/;
/** What begins another block, and so ends a table. */
const BLOCK = /^ {0,3}(?:#{1,6}(?:\s|$)|`{3}|~{3}|[-*+][ \t]|\d{1,9}[.)][ \t]|<[/!a-z]|(?:\*[ \t]*){3,}$|(?:-[ \t]*){3,}$|(?:_[ \t]*){3,}$)/i;
const QUOTE = /^(?: {0,3}> ?)+/;

/** The cells of a table's line; `\|` is a pipe in a cell. */
function cellsOf(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!;
    if (c === "\\" && i + 1 < line.length) cell += line[++i] === "|" ? "|" : `\\${line[i]}`;
    else if (c === "|") {
      cells.push(cell);
      cell = "";
    } else cell += c;
  }
  if (cells.length === 0) return [cell.trim()];
  // The pipes at both ends hold no cell of their own.
  if (cell.trim()) cells.push(cell);
  if (/^\s*\|/.test(line)) cells.shift();
  return cells.map((words) => words.trim());
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };
const entities = (text: string): string =>
  text.replace(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z]+));/gi, (whole, decimal?: string, hex?: string, name?: string) => {
    if (name) return NAMED[name.toLowerCase()] ?? whole;
    const code = decimal ? Number(decimal) : parseInt(hex!, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

function wordsOf(nodes: Inline[]): string {
  return nodes
    .map((node) => {
      if (node.type === "text") return entities(node.text).replace(/(?<!=)==(?![\s=])(.*?[^\s=])==(?!=)/g, "$1");
      if (node.type === "code") return node.text;
      if (node.type === "math") return node.tex;
      if (node.type === "wiki") return node.label;
      if (node.type === "break") return "\n";
      return wordsOf(node.children);
    })
    .join("");
}

/** A cell as it reads on the page: its words without marks, and `<br>` as a new line. */
export function plainCell(source: string): string {
  // Code keeps what looks like a tag; everywhere else a tag is how a colour or a line break is written.
  const text = source.replace(/(`+)(?!`)[^]*?[^`]\1(?!`)|(?<!\\)<br\s*\/?>|(?<!\\)<\/?[a-z][a-z\d-]*(?:\s[^<>]*)?\/?>/gi, (found) => (found.startsWith("`") ? found : /^<br/i.test(found) ? "\n" : ""));
  return wordsOf(parseInline(text))
    .split("\n")
    .map((line) => line.replace(/[^\S\n]+/g, " ").trim())
    .join("\n")
    .trim();
}

/** Every table of a page's text, first to last. */
export function tablesIn(markdown: string): PageTable[] {
  const lines = splitFrontmatter(markdown).body.split(/\r?\n/);
  const out: PageTable[] = [];
  let fence: { mark: string; quote: boolean } | null = null;
  let heading: string | undefined;
  for (let i = 0; i < lines.length; i++) {
    // A table in a quote or a callout is one of the page's as well.
    const quote = QUOTE.test(lines[i]!);
    const inner = (n: number): string | null => {
      const line = lines[n];
      if (line === undefined || QUOTE.test(line) !== quote) return null;
      return quote ? line.replace(QUOTE, "") : line;
    };
    // Code in a quote ends with the quote; in code outside one, `>` is only a sign.
    if (fence?.quote && !quote) fence = null;
    const line: string = fence && !fence.quote ? lines[i]! : inner(i)!;
    const mark: string | undefined = FENCE.exec(line)?.[1];
    if (mark && (fence === null || (mark[0] === fence.mark[0] && mark.length >= fence.mark.length))) {
      fence = fence === null ? { mark, quote } : null;
      continue;
    }
    if (fence !== null) continue;
    const title = HEADING.exec(line);
    if (title) {
      heading = plainCell(title[1]!) || undefined;
      continue;
    }
    const rule = inner(i + 1);
    if (rule === null || !rule.includes("-") || !(line.includes("|") || rule.includes("|")) || !line.trim() || /^(?: {4}|\t)/.test(line) || /^(?: {4}|\t)/.test(rule)) continue;
    const header = cellsOf(line);
    const rules = cellsOf(rule);
    if (rules.length !== header.length || !rules.every((cell) => RULE_CELL.test(cell))) continue;
    const rows: string[][] = [];
    let next = i + 2;
    for (; ; next++) {
      const row = inner(next);
      if (row === null || !row.trim() || BLOCK.test(row) || /^(?: {4}|\t)/.test(row)) break;
      const cells = cellsOf(row);
      rows.push(header.map((_, c) => plainCell(cells[c] ?? "")));
    }
    out.push({ index: out.length, ...(heading !== undefined && { heading }), header: header.map(plainCell), rows });
    i = next - 1;
  }
  return out;
}
