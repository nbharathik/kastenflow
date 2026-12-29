// A slide's evidence as lines a person edits: each Markdown block is a line of a list, words, a picture, a table, code or a formula. The blocks
// stay the truth; every change here gives the blocks after it and leaves the ones it does not touch exactly as they were written.

/** A block as the dialog shows it. */
export type Piece =
  | { kind: "item"; depth: number; marker: string; ordered: boolean; task: "open" | "done" | null; text: string }
  | { kind: "words"; text: string }
  | { kind: "picture"; alt: string; src: string }
  | { kind: "table"; rows: string[][] }
  | { kind: "code"; code: string }
  | { kind: "math"; latex: string };

/** Where the caret goes after a change: a line, and how far into its words. */
export interface Caret {
  line: number;
  at: number;
}

export interface Changed {
  blocks: string[];
  caret: Caret;
}

const ITEM = /^([ \t]*)((?:[-*+]|\d{1,9}[.)])[ \t]+(?:\[[ xX]\][ \t]+)?|(?:[-*+]|\d{1,9}[.)])$)(.*)$/;
const PICTURE = /^\s*!\[((?:\\.|[^\]\\])*)\]\(\s*<?([^\s>)]+)>?(?:\s+"[^"]*")?\s*\)\s*$/;
/** An item one level deeper is indented by this much more. */
const STEP = "  ";

const depthOf = (indent: string): number => Math.floor(indent.replaceAll("\t", STEP).length / STEP.length);

/** The cells of a line of a table. */
const cellsOf = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||(?<!\\)\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replaceAll("\\|", "|"));

/** What a block of Markdown is to a person. */
export function pieceOf(block: string): Piece {
  if (!block.includes("\n")) {
    const item = ITEM.exec(block);
    if (item) {
      const marker = item[2] ?? "";
      const task = /\[([ xX])\]/.exec(marker)?.[1];
      return { kind: "item", depth: depthOf(item[1] ?? ""), marker, ordered: /^\d/.test(marker), task: task === undefined ? null : task === " " ? "open" : "done", text: item[3] ?? "" };
    }
    const picture = PICTURE.exec(block);
    if (picture) return { kind: "picture", alt: picture[1] ?? "", src: (picture[2] ?? "").replace(/^(?:\.\.?\/)+(?=assets\/)/, "") };
  }
  const text = block.trim();
  const fence = /^(`{3,}|~{3,}).*\n([\s\S]*?)(?:\n?\1[`~]*)?$/.exec(text);
  if (fence) return { kind: "code", code: fence[2] ?? "" };
  if (text.startsWith("$$")) return { kind: "math", latex: text.replace(/^\$\$|\$\$$/g, "").trim() };
  if (text.startsWith("|")) return { kind: "table", rows: text.split("\n").filter((line, i) => !(i === 1 && /^[\s|:-]+$/.test(line))).map(cellsOf) };
  return { kind: "words", text: block };
}

/** Whether a piece is words that can be typed in. */
export const isLine = (piece: Piece): piece is Extract<Piece, { text: string }> => piece.kind === "item" || piece.kind === "words";

const itemOf = (depth: number, marker: string, text: string): string => `${STEP.repeat(depth)}${marker}${text}`;
/** The marker of a new line after one with this: the same kind of list, a task not yet done. */
const nextMarker = (marker: string): string => {
  const plain = marker.replace(/\[[xX]\]/, "[ ]");
  return /\s$/.test(plain) ? plain : `${plain} `;
};

/** The block with other words, its indent and marker as they were. */
export function withText(block: string, text: string): string {
  const item = block.includes("\n") ? null : ITEM.exec(block);
  if (!item) return text;
  const marker = item[2] ?? "";
  return `${item[1] ?? ""}${/\s$/.test(marker) || text === "" ? marker : `${marker} `}${text}`;
}

const replaced = (blocks: readonly string[], from: number, count: number, ...by: string[]): string[] => [...blocks.slice(0, from), ...by, ...blocks.slice(from + count)];

/** Puts `lines` (Markdown, without markers) in place of the words of line `at`: the first stays that line, the others are new ones after it. */
export function putLines(blocks: readonly string[], at: number, lines: readonly string[]): string[] {
  const piece = pieceOf(blocks[at] ?? "");
  const [first = "", ...rest] = lines;
  const more = rest.map((text) => (piece.kind === "item" ? itemOf(piece.depth, nextMarker(piece.marker), text) : text));
  return replaced(blocks, at, 1, withText(blocks[at] ?? "", first), ...more);
}

/** A new, empty line after the block `at` (-1 for the first), a list's own kind of line where it follows one. */
export function addLine(blocks: readonly string[], at: number): Changed {
  const piece = pieceOf(blocks[at] ?? "");
  const line = piece.kind === "item" ? itemOf(piece.depth, nextMarker(piece.marker), "") : "- ";
  return { blocks: replaced(blocks, at + 1, 0, line), caret: { line: at + 1, at: 0 } };
}

/** Takes a block away. The caret goes to the end of what is before it. */
export function removeLine(blocks: readonly string[], at: number): Changed {
  return { blocks: replaced(blocks, at, 1), caret: { line: Math.max(at - 1, 0), at: at === 0 ? 0 : Number.MAX_SAFE_INTEGER } };
}

/** The items under the one at `at`: how many blocks after it are deeper than it. */
function under(blocks: readonly string[], at: number, depth: number): number {
  let count = 0;
  for (const block of blocks.slice(at + 1)) {
    const piece = pieceOf(block);
    if (piece.kind !== "item" || piece.depth <= depth) break;
    count += 1;
  }
  return count;
}

/** Moves an item, and the ones under it, a level deeper (1) or back (-1). Null when it cannot go there. */
export function indentLine(blocks: readonly string[], at: number, by: 1 | -1): string[] | null {
  const piece = pieceOf(blocks[at] ?? "");
  if (piece.kind !== "item") return null;
  if (by < 0 ? piece.depth === 0 : !canDeepen(blocks, at, piece.depth)) return null;
  const count = 1 + under(blocks, at, piece.depth);
  const moved = blocks.slice(at, at + count).map((block) => {
    const item = pieceOf(block);
    return item.kind === "item" ? itemOf(item.depth + by, item.marker, item.text) : block;
  });
  return replaced(blocks, at, count, ...moved);
}

/** An item goes at most one level deeper than the one before it. */
function canDeepen(blocks: readonly string[], at: number, depth: number): boolean {
  const before = pieceOf(blocks[at - 1] ?? "");
  return at > 0 && before.kind === "item" && before.depth >= depth;
}

/**
 * Backspace at the start of a line: a nested item goes a level back; otherwise its words join the line before it, given as Markdown with the
 * length of its text (`lengthOf`). A picture or a table before it stays, and an empty line goes. Null when there is nothing to do.
 */
export function joinLine(blocks: readonly string[], at: number, lengthOf: (markdown: string) => number): Changed | null {
  const piece = pieceOf(blocks[at] ?? "");
  if (!isLine(piece)) return null;
  if (piece.kind === "item" && piece.depth > 0) {
    const next = indentLine(blocks, at, -1);
    return next && { blocks: next, caret: { line: at, at: 0 } };
  }
  const before = pieceOf(blocks[at - 1] ?? "");
  if (at === 0 || !isLine(before)) return piece.text === "" ? removeLine(blocks, at) : null;
  return { blocks: replaced(blocks, at - 1, 2, withText(blocks[at - 1] ?? "", before.text + piece.text)), caret: { line: at - 1, at: lengthOf(before.text) } };
}

/** The number each numbered item shows: they count on within one list. Null for everything else. */
export function numbersOf(pieces: readonly Piece[]): (number | null)[] {
  const at: number[] = [];
  return pieces.map((piece) => {
    if (piece.kind !== "item") {
      at.length = 0;
      return null;
    }
    at.length = piece.depth + 1;
    if (!piece.ordered) {
      at[piece.depth] = 0;
      return null;
    }
    const number = (at[piece.depth] ?? 0) + 1;
    at[piece.depth] = number;
    return number;
  });
}

/** Lines pasted as text, without the marks of a list in front of them; empty ones are left out. */
export const pastedLines = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^(?:[-*+•]|\d{1,9}[.)])\s+/, ""))
    .filter((line, _, all) => line !== "" || all.length === 1);
