// The marks of Markdown in a line, as the core reads them (replace/marks.rs):
// what makes it a list item, a heading, a quote or a row of a table, what
// makes words bold, and the dollars of a formula. The window shows none of
// them as text, so a find passes over them.

import { citationGroups } from "../../pages/editor/cite/scan";

export type Range = [number, number];

const MARKER = /^(?:[-+*]|\d{1,9}[.)])(?=[ \t]|$)/;
const HEADING = /^#{1,6}(?=[ \t]|$)/;
const BLANKS = /^[ \t]*/;

/** Where the text of a line starts: after its indent, quote marks, list marker with its box, heading signs or callout type. */
export function textStart(line: string): number {
  const blank = (from: number) => from + BLANKS.exec(line.slice(from))![0].length;
  let at = blank(0);
  let quoted = false;
  for (;;) {
    const rest = line.slice(at);
    const marker = MARKER.exec(rest);
    if (rest.startsWith(">")) {
      quoted = true;
      at = blank(at + 1);
    } else if (marker) {
      at = blank(at + marker[0].length);
      if (/^\[[ xX]\](?=[ \t]|$)/.test(line.slice(at))) return blank(at + 3);
    } else break;
  }
  const rest = line.slice(at);
  const callout = quoted ? /^\[![^\]]*\][+-]?/.exec(rest) : null;
  const sign = callout ?? HEADING.exec(rest);
  return sign ? blank(at + sign[0].length) : at;
}

/** A rule, the line under a heading, or the row of dashes of a table. */
export function isRuled(line: string): boolean {
  const text = line.trim();
  return /^(?=.*-)[-|:\s]+$/.test(text) || /^=+$/.test(text) || /^(?:\*\s*){3,}$/.test(text) || /^(?:_\s*){3,}$/.test(text);
}

/** Where in `line` a backslash keeps it from starting a list, a heading, a rule, a quote or a code block; -1 when it starts none. */
export function blockAt(line: string): number {
  const text = line.trimStart();
  const start = line.length - text.length;
  const marker = MARKER.exec(text);
  if (marker) return start + marker[0].length - 1;
  return /^(?:```|~~~|>)/.test(text) || HEADING.test(text) || (isRuled(text) && !/^[|:]/.test(text)) ? start : -1;
}

/** The marks of bold, italic, struck and highlighted words from `from` on, where a run that opens has one that closes after it. */
export function emphasis(line: string, from: number): Range[] {
  const runs: { mark: string; range: Range; opens: boolean; closes: boolean; paired: boolean; left: number }[] = [];
  for (let i = from; i < line.length; ) {
    const mark = line[i]!;
    if (mark === "\\" || !"*_~=".includes(mark)) {
      i += mark === "\\" ? 2 : 1;
      continue;
    }
    let end = i;
    while (line[end] === mark) end++;
    const length = end - i;
    const [before, after] = [line.slice(Math.max(0, i - 2), i), line.slice(end, end + 2)];
    const [wordBefore, wordAfter] = [mark === "_" && /[\p{L}\p{N}]$/u.test(before), mark === "_" && /^[\p{L}\p{N}]/u.test(after)];
    if (mark === "~" ? length <= 2 : mark !== "=" || length === 2) {
      runs.push({ mark, range: [i, end], opens: /^\S/.test(after) && !wordBefore, closes: /\S$/.test(before) && !wordAfter, paired: false, left: length });
    }
    i = end;
  }
  let open: typeof runs = [];
  for (const run of runs) {
    while (run.closes && run.left > 0) {
      const at = open.findLastIndex((o) => o.mark === run.mark);
      const other = open[at];
      if (!other) break;
      const used = Math.min(run.left, other.left);
      run.left -= used;
      other.left -= used;
      run.paired = other.paired = true;
      open = open.slice(0, other.left === 0 ? at : at + 1);
    }
    if (run.opens && run.left > 0) open.push(run);
  }
  return runs.filter((run) => run.paired).map((run) => run.range);
}

/** The formulas in a line, each whole and what is between its dollars: no blank inside the dollars, no digit after them. */
export function formulas(line: string): { full: Range; content: Range }[] {
  const nextDollar = (from: number) => {
    let i = from;
    while (i < line.length && line[i] !== "$") i += line[i] === "\\" ? 2 : 1;
    return i < line.length ? i : -1;
  };
  const out: { full: Range; content: Range }[] = [];
  for (let open = nextDollar(0); open >= 0; ) {
    const fence = line[open + 1] === "$" ? 2 : 1;
    const start = open + fence;
    const close = fence === 2 ? line.indexOf("$$", start) : nextDollar(start);
    const inner = close < 0 ? "" : line.slice(start, close);
    const end = close + fence;
    const valid = inner.trim() !== "" && (fence === 2 || (inner.trim() === inner && !/\d/.test(line[end] ?? "")));
    if (valid) out.push({ full: [open, end], content: [start, close] });
    open = nextDollar(valid ? end : start);
  }
  return out;
}

/** Backslashes that make the mark after them plain or break the line, names of characters such as `&nbsp;`, and footnote marks. */
export function writtenMarks(line: string): Range[] {
  const out: Range[] = [];
  for (const found of line.matchAll(/\\([\s\S]?)|&[A-Za-z0-9#]{2,};|\[\^[^\]]*\]/g)) {
    if (!found[0].startsWith("\\")) out.push([found.index, found.index + found[0].length]);
    else if (/^[!-/:-@[-`{-~]?$/.test(found[1]!)) out.push([found.index, found.index + 1]);
  }
  return out;
}

/** The pipes between the cells of a row. */
export function pipes(line: string): Range[] {
  return [...line.matchAll(/\\[\s\S]|\|/g)].filter((found) => found[0] === "|").map((found) => [found.index, found.index + 1]);
}

/** The keys of the citations in a line, with their `@`. */
export const citedKeys = (line: string): Range[] => citationGroups(line).flatMap((group) => group.items.map((item): Range => [item.keyFrom - 1, item.keyTo]));

/** What makes a line a list item, a row and so on, or the whole line when it holds no text. */
export function structure(line: string): Range[] {
  const start = textStart(line);
  if (isRuled(line.slice(start))) return [[0, line.length]];
  const end = line.replace(/[ \t]+$/, "").length;
  // Two spaces at the end break the line.
  return [[0, start], ...(line.length - end > 1 ? [[end, line.length] as Range] : [])];
}
