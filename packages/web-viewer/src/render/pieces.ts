// The parser's work grows with the square of a text's length, so a long note
// is read in pieces. A piece ends only where Markdown lets one: at an empty
// line outside code, formulas and comments, before a line that starts at the
// margin. The pieces' trees joined are the tree of the whole.

import type { Md } from "./markdown";

/** A text up to this size is read whole. */
export const WHOLE = 16_000;
/** A piece holds at least this much, and a list is cut between its items past `MOST`. */
const LEAST = 6_000;
const MOST = 16_000;

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const DOLLARS = /^ {0,3}\${2,}/;
const ITEM = /^(?:[-*+]|\d{1,9}[.)])(?:[ \t]|$)/;
/** HTML that runs on over empty lines, and what ends it. */
const RUNS_ON: [RegExp, RegExp][] = [
  [/^ {0,3}<!--/, /-->/],
  [/^ {0,3}<(?:script|pre|style|textarea)(?:[\s>]|$)/i, /<\/(?:script|pre|style|textarea)>/i],
  [/^ {0,3}<\?/, /\?>/],
  [/^ {0,3}<!\[CDATA\[/, /\]\]>/],
  [/^ {0,3}<![A-Za-z]/, />/],
];

export interface PieceOfText {
  from: number;
  to: number;
  /** The cut before it lies inside a list, which the join mends. */
  midList: boolean;
}

export function piecesOf(src: string): PieceOfText[] {
  const pieces: PieceOfText[] = [];
  let from = 0;
  let midList = false;
  let inList = false;
  let blank = false;
  let fence: string | null = null;
  let maths = false;
  let until: RegExp | null = null;
  const cut = (at: number, list: boolean) => {
    pieces.push({ from, to: at, midList });
    from = at;
    midList = list;
  };
  for (let at = 0; at < src.length; ) {
    const end = src.indexOf("\n", at);
    const next = end < 0 ? src.length : end + 1;
    // A line's start says all that is asked here; a line may be a megabyte long.
    const line = src.slice(at, Math.min(at + 400, end < 0 ? src.length : end));
    if (fence !== null) {
      const close = FENCE.exec(line);
      if (close && close[1]!.startsWith(fence) && !close[2]!.trim()) fence = null;
    } else if (maths) {
      if (DOLLARS.test(line)) maths = false;
    } else if (until) {
      if (until.test(src.slice(at, next))) until = null;
    } else {
      const margin = /^[^\s]/.test(line);
      const item = ITEM.test(line);
      if (margin && at > from) {
        if (blank && !item && at - from >= LEAST) cut(at, false);
        else if (item && inList && at - from >= MOST) cut(at, true);
      }
      if (item) inList = true;
      else if (margin && blank) inList = false;
      const open = FENCE.exec(line);
      const runs = RUNS_ON.find(([start]) => start.test(line));
      if (open && !(open[1]!.startsWith("`") && open[2]!.includes("`"))) fence = open[1]!;
      else if (DOLLARS.test(line) && !/\$/.test(line.replace(DOLLARS, ""))) maths = true;
      else if (runs && !runs[1].test(src.slice(at, next).replace(runs[0], ""))) until = runs[1];
      blank = line.trim() === "";
      at = next;
      continue;
    }
    blank = false;
    at = next;
  }
  cut(src.length, false);
  return pieces;
}

const DEFINITION = /^ {0,3}\[((?:\\.|[^\]\\]){1,999})\]:[ \t]*\S.*$/gm;
const NAMED = /\[((?:\\.|[^[\]\\]){1,999})\]/g;
const key = (label: string) => label.trim().replace(/\s+/g, " ").toLowerCase();

/** Reads `src` in pieces with `parse`, and gives one tree with the places of the whole text. */
export function parseInPieces(src: string, parse: (text: string) => Md): Md {
  // A reference is only read as one where its definition is known, so each
  // piece is given, after its own text, the definitions it names.
  const definitions = new Map<string, string>();
  for (const match of src.matchAll(DEFINITION)) if (!definitions.has(key(match[1]!))) definitions.set(key(match[1]!), match[0]);
  const children: Md[] = [];
  for (const piece of piecesOf(src)) {
    const text = src.slice(piece.from, piece.to);
    const named = new Set<string>();
    if (definitions.size > 0) {
      for (const match of text.matchAll(NAMED)) {
        const definition = definitions.get(key(match[1]!));
        if (definition) named.add(definition);
      }
    }
    const tree = parse(named.size > 0 ? `${text}\n\n${[...named].join("\n\n")}` : text);
    const own = (tree.children ?? []).filter((node) => (node.position?.start.offset ?? 0) < text.length);
    own.forEach((node) => move(node, piece.from));
    const last = children[children.length - 1];
    const first = own[0];
    if (piece.midList && last?.type === "list" && first?.type === "list" && Boolean(last.ordered) === Boolean(first.ordered)) {
      last.children!.push(...first.children!);
      last.spread = Boolean(last.spread) || Boolean(first.spread);
      if (last.position && first.position) last.position = { start: last.position.start, end: first.position.end };
      own.shift();
    }
    for (const node of own) children.push(node);
  }
  return { type: "root", children };
}

function move(node: Md, by: number): void {
  const waiting = [node];
  for (let one = waiting.pop(); one; one = waiting.pop()) {
    if (one.position) {
      one.position = { start: { offset: (one.position.start.offset ?? 0) + by }, end: { offset: (one.position.end.offset ?? 0) + by } };
    }
    if (one.children) for (const child of one.children) waiting.push(child);
  }
}
