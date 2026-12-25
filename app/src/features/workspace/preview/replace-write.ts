// The core's replace (replace.rs) in the Markdown of a page, for the browser
// preview: a replacement is escaped for Markdown in prose and for HTML between
// tags, and written as it is inside code and formulas.

import type { FindSpec } from "../../../lib/vault/types";
import { blockAt, textStart, type Range } from "./replace-marks";
import { findInBody, type Found } from "./replace-text";

// -- Escaping ---------------------------------------------------------------

function entityAt(chars: readonly string[], at: number): boolean {
  let n = at + 1;
  while (n < chars.length && /[\p{L}\p{N}#]/u.test(chars[n]!)) n++;
  return n > at + 1 && chars[n] === ";";
}

/** The replacement as Markdown prose, its marks escaped; those of a web address that may stand in one are part of it. */
function prose(withText: string): string {
  const chars = Array.from(withText);
  const address = chars.map(() => false);
  for (const found of withText.matchAll(/(?<![\p{L}\p{N}])https?:\/\/\S*/gu)) {
    const start = Array.from(withText.slice(0, found.index)).length;
    address.fill(true, start, start + Array.from(found[0]).length);
  }
  return chars
    .map((c, i) => {
      const inside = i > 0 && /[\p{L}\p{N}]/u.test(chars[i - 1]!) && /[\p{L}\p{N}]/u.test(chars[i + 1] ?? "");
      const escape = "\\`[]<>|".includes(c) || ("*~$".includes(c) && !address[i]) || (c === "_" && !inside && !address[i]) || (c === "&" && entityAt(chars, i));
      return escape ? `\\${c}` : c;
    })
    .join("");
}

/** The replacement as text inside HTML. */
function html(withText: string): string {
  const chars = Array.from(withText);
  return chars.map((c, i) => (c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" && entityAt(chars, i) ? "&amp;" : c)).join("");
}

// -- Checks and the replacement ----------------------------------------------

/** Refuses a search text that is not 1 to 200 characters of one line. */
export function checkSpec(spec: FindSpec): void {
  const length = Array.from(spec.query).length;
  if (length < 1 || length > 200) throw new Error("The text to find is 1 to 200 characters");
  if (/\p{Cc}/u.test(spec.query)) throw new Error("The text to find is one line, without tabs, line breaks or control characters");
}

/** Refuses a replacement that is not at most 1,000 characters of one line. */
export function checkWith(withText: string): void {
  if (Array.from(withText).length > 1000) throw new Error("The replacement is at most 1000 characters");
  if (/\p{Cc}/u.test(withText)) throw new Error("The replacement is one line, without tabs, line breaks or control characters");
}

const refused = (why: string) => new Error(`${why}, so nothing was replaced`);

/** The replacement as it is written in the place of `m`, or why it cannot be. */
function pieceFor(m: Found, before: string, withText: string): string {
  if (m.ctx === "prose") return prose(withText);
  if (m.ctx === "html") return html(withText);
  if (m.ctx === "inline" && withText.includes("`")) throw refused("A replacement with a backtick would end a code span early");
  if (m.ctx === "math" && withText.includes("$")) throw refused("A replacement with a dollar sign would end a formula early");
  if (m.ctx === "mathBlock" && /\$\$|^\$|\$$/.test(withText)) throw refused("A replacement with dollar signs would end a formula early");
  if (m.ctx === "block" && before.trim() === "" && /^\s*(```|~~~)/.test(withText)) throw refused("A replacement that starts with a code fence would end a code block");
  // A pipe in a row of a table ends the cell, also in code and formulas.
  return m.row ? withText.replace(/\\[\s\S]|\|/g, (found) => (found === "|" ? "\\|" : found)) : withText;
}

/** Whether `text` ends in a backslash that is not the second of a pair. */
const oddBackslashes = (text: string) => /\\*$/.exec(text)![0].length % 2 === 1;
const PUNCTUATION = /^[!-/:-@[-`{-~]/;

/** Marks with nothing left between them (`****`, `~~~~`, `$$`) would read as a rule or open a block, so they go with the last of their text. */
function withEmptyMarks(line: string, [from, to]: Range): Range {
  for (;;) {
    const mark = /([*_`~$=])\1*$/.exec(line.slice(0, from))?.[0] ?? "";
    const after = line.slice(to).length - line.slice(to).replace(/^([*_`~$=])\1*/, "").length;
    const paired = mark !== "" && line[to] === mark[0] && after === mark.length && (mark[0] === "=" ? after === 2 : !"~$".includes(mark[0]!) || after <= 2);
    if (!paired || oddBackslashes(line.slice(0, from - after))) return [from, to];
    [from, to] = [from - after, to + after];
  }
}

/** A line with its matches replaced. */
function replaceInLine(line: string, found: readonly Found[], withText: string): string {
  let out = "";
  let cursor = 0;
  let opens = -1;
  for (let i = 0; i < found.length; i++) {
    const m = found[i]!;
    let [start, end]: Range = [m.start - m.lineStart, m.end - m.lineStart];
    let piece = pieceFor(m, line.slice(0, start), withText);
    if (withText.trim() === "") {
      // Matches side by side leave nothing together.
      while (found[i + 1] && found[i + 1]!.start - m.lineStart === end) {
        end = found[++i]!.end - m.lineStart;
        piece += withText;
      }
      if (m.ctx !== "html" && m.ctx !== "block") [start, end] = withEmptyMarks(line, [start, end]);
      start = Math.max(start, cursor);
    }
    let before = line.slice(cursor, start);
    let first = start <= textStart(line);
    if (m.ctx === "prose" && oddBackslashes(line.slice(0, start))) {
      if (PUNCTUATION.test(line.slice(start))) {
        // It kept the mark that goes from formatting.
        before = before.slice(0, -1);
        first = start <= textStart(line) + 1;
      } else if (!/^[^!-/:-@[-`{-~]/.test(piece + line.slice(end))) piece = `\\${piece}`;
    }
    out += before;
    if (m.ctx === "prose" && opens < 0 && first) opens = out.length;
    out += piece;
    cursor = end;
  }
  out += line.slice(cursor);
  const at = opens < 0 ? -1 : blockAt(out.slice(opens));
  return at < 0 ? out : `${out.slice(0, opens + at)}\\${out.slice(opens + at)}`;
}

/** `body` with every match replaced, and how many there were. Everything else stays as it was. */
export function replaceInBody(body: string, spec: FindSpec, withText: string): { text: string; count: number } {
  checkSpec(spec);
  checkWith(withText);
  const found = findInBody(body, spec);
  let out = "";
  let cursor = 0;
  for (let i = 0; i < found.length; ) {
    const { lineStart } = found[i]!;
    let next = i;
    while (found[next]?.lineStart === lineStart) next++;
    const newline = body.indexOf("\n", lineStart);
    const end = lineStart + body.slice(lineStart, newline < 0 ? body.length : newline).replace(/\r+$/, "").length;
    out += body.slice(cursor, lineStart) + replaceInLine(body.slice(lineStart, end), found.slice(i, next), withText);
    cursor = end;
    i = next;
  }
  return { text: out + body.slice(cursor), count: found.length };
}
