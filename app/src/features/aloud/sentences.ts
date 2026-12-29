// What a page says when it is read aloud: a list of sentences in order, each
// with its place in the page, from the document of the open editor, so words
// not saved yet are read too. Nothing here changes the page.

import type { Node as ProseNode } from "@milkdown/kit/prose/model";

import { parseWikiTarget } from "../pages/editor/links";
import { LONGEST, sentencesIn, spoken, type Span } from "./sentence-split";

/** One thing to say, and where it stands in the page. */
export interface Sentence {
  text: string;
  from: number;
  to: number;
  /** It is a whole block (a picture, code), so the block is marked, not words. */
  block?: true;
}

export interface Reading {
  lang: string;
  /** Only the words between these places: what is picked. */
  only?: Span;
}

/** A piece of a paragraph: its words as they are said, and where they stand. */
interface Piece {
  at: number;
  words: string;
  from: number;
  to: number;
  /** A formula, a link to a page or a picture: one thing, whatever is said for it. */
  whole: boolean;
}

const attr = (node: ProseNode, name: string): string => (typeof node.attrs[name] === "string" ? (node.attrs[name] as string).trim() : "");

/** The words said for something inside a line that is not text. */
function inlineWords(node: ProseNode): string {
  switch (node.type.name) {
    case "hardbreak":
      return " ";
    case "math_inline":
      return "formula";
    case "wiki_link": {
      const { title, alias } = parseWikiTarget(attr(node, "value"));
      return alias || title.split("/").at(-1)!.replace(/\.md$/i, "");
    }
    case "image":
      return attr(node, "alt") || attr(node, "title") || "image";
    default:
      return "";
  }
}

function piecesOf(block: ProseNode, start: number, only?: Span): Piece[] {
  const pieces: Piece[] = [];
  let at = 0;
  block.forEach((node, offset) => {
    let from = start + offset;
    let to = from + node.nodeSize;
    let words = node.isText ? node.text! : inlineWords(node);
    if (only) {
      if (to <= only.from || from >= only.to) return;
      if (node.isText) {
        words = words.slice(Math.max(0, only.from - from), only.to - from);
        from = Math.max(from, only.from);
        to = Math.min(to, only.to);
      }
    }
    if (!words) return;
    pieces.push({ at, words, from, to, whole: !node.isText });
    at += words.length;
  });
  return pieces;
}

/** The place in the page of a place in the paragraph's words. */
function placeOf(pieces: readonly Piece[], at: number, end: boolean): number {
  const piece = pieces.find((p) => (end ? at > p.at && at <= p.at + p.words.length : at >= p.at && at < p.at + p.words.length)) ?? pieces.at(-1)!;
  if (piece.whole) return end ? piece.to : piece.from;
  return piece.from + at - piece.at;
}

/** The sentences of a paragraph or a heading; `lead` is said before the first ("To do:"). */
function ofText(block: ProseNode, start: number, how: Reading, lead: string): Sentence[] {
  const pieces = piecesOf(block, start, how.only);
  const words = pieces.map((p) => p.words).join("");
  return sentencesIn(words, how.lang).map((span, i) => ({
    text: (i === 0 && lead ? `${lead} ` : "") + spoken(words.slice(span.from, span.to)),
    from: placeOf(pieces, span.from, false),
    to: placeOf(pieces, span.to, true),
  }));
}

const cellWords = (cell: ProseNode): string => {
  const lines: string[] = [];
  cell.descendants((node) => {
    if (!node.isTextblock) return true;
    const words = piecesOf(node, 0).map((p) => p.words).join("");
    if (words.trim()) lines.push(spoken(words));
    return false;
  });
  return lines.join(", ");
};

/** A table row by row, each cell after the heading of its column. */
function ofTable(table: ProseNode, start: number, how: Reading): Sentence[] {
  const { only } = how;
  // Words picked in one cell are read as they stand.
  if (only) {
    const $from = table.resolve(Math.max(0, Math.min(only.from - start, table.content.size)));
    if (only.from > start && only.to < start + table.content.size && $from.depth >= 2) {
      const cellStart = start + $from.start(2);
      if (only.to <= cellStart + $from.node(2).content.size) return walk($from.node(2), cellStart, how);
    }
  }
  const out: Sentence[] = [];
  const heads: string[] = [];
  const head = table.firstChild;
  head?.forEach((cell) => void heads.push(cellWords(cell)));
  // The headings are said with every row, so alone only where no row has words.
  let filled = false;
  table.forEach((row, _offset, index) => {
    if (index > 0 && row.textContent.trim()) filled = true;
  });
  table.forEach((row, offset, index) => {
    if (index === 0 && filled) return;
    const rowAt = start + offset + 1;
    if (only && (rowAt + row.content.size <= only.from || rowAt >= only.to)) return;
    let said: Sentence | null = null;
    row.forEach((cell, cellOffset, column) => {
      const words = cellWords(cell);
      if (!words) return;
      const heading = index === 0 ? "" : heads[column];
      const text = `${heading ? `${heading}: ` : ""}${words}${/[.!?…]$/.test(words) ? "" : "."}`;
      const from = rowAt + cellOffset;
      const to = from + cell.nodeSize;
      if (said && said.text.length + text.length < LONGEST) said = Object.assign(said, { text: `${said.text} ${text}`, to });
      else out.push((said = { text, from, to }));
    });
  });
  return out;
}

const block = (text: string, node: ProseNode, pos: number): Sentence[] => [{ text, from: pos, to: pos + node.nodeSize, block: true }];

/** What is said before the words of a list's item: its number, or whether a to-do is done. */
function leadOf(item: ProseNode, list: ProseNode, index: number): string {
  if (typeof item.attrs.checked === "boolean") return item.attrs.checked ? "Done:" : "To do:";
  if (list.type.name !== "ordered_list") return "";
  const first = Number(list.attrs.order ?? 1);
  return `${(Number.isFinite(first) ? first : 1) + index}:`;
}

function ofBlock(node: ProseNode, pos: number, how: Reading, lead: string): Sentence[] {
  switch (node.type.name) {
    case "code_block":
      return block("Code, skipped.", node, pos);
    case "math_block":
      return block("Formula.", node, pos);
    case "image-block": {
      const words = attr(node, "alt") || attr(node, "caption");
      return block(words ? `Image: ${spoken(words)}` : "Image.", node, pos);
    }
    case "table":
      return ofTable(node, pos + 1, how);
    case "bullet_list":
    case "ordered_list": {
      const out: Sentence[] = [];
      node.forEach((item, offset, index) => void out.push(...within(item, pos + 1 + offset, how, leadOf(item, node, index))));
      return out;
    }
    default:
      if (node.isTextblock) return ofText(node, pos + 1, how, lead);
      return node.isLeaf || node.isAtom ? [] : walk(node, pos + 1, how, lead);
  }
}

/** The sentences of the block at `pos`, or none when nothing of it is picked. */
function within(node: ProseNode, pos: number, how: Reading, lead = ""): Sentence[] {
  if (how.only && (pos + node.nodeSize <= how.only.from || pos >= how.only.to)) return [];
  return ofBlock(node, pos, how, lead);
}

/** Everything in `parent`, whose content starts at `start`. */
function walk(parent: ProseNode, start: number, how: Reading, lead = ""): Sentence[] {
  const out: Sentence[] = [];
  parent.forEach((node, offset, index) => void out.push(...within(node, start + offset, how, index === 0 ? lead : "")));
  return out;
}

/** The sentences of a page in order, or of the words picked in it. */
export const sentencesOf = (doc: ProseNode, how: Reading): Sentence[] => walk(doc, 0, how);

/** Which of `sentences` the caret at `pos` is in, or comes before; the first when there is none after it. */
export function sentenceAt(sentences: readonly Sentence[], pos: number): number {
  return Math.max(0, sentences.findIndex((s) => s.to > pos));
}
