// What a page said and what it says now, word by word, for showing the two beside each other.

import type { Element, Text } from "@kasten-slides/wasm";

import { partsOf } from "./parts.ts";

export interface Piece {
  text: string;
  /** It is not in the other one. */
  changed: boolean;
}

/** Above this many pairs of words the whole middle is marked instead of being compared word by word. */
const MOST = 4_000_000;

const tokens = (text: string): string[] => text.match(/\s+|[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu) ?? [];

function pieces(words: readonly string[], changed: readonly boolean[]): Piece[] {
  const out: Piece[] = [];
  words.forEach((word, i) => {
    const last = out[out.length - 1];
    // A space between two changed words is marked with them, so a changed phrase reads as one.
    const mark = changed[i] === true || (/^[ \t]+$/.test(word) && changed[i - 1] === true && changed[i + 1] === true);
    if (last && last.changed === mark) last.text += word;
    else out.push({ text: word, changed: mark });
  });
  return out;
}

/** The two texts, each with the words that the other does not have marked. */
export function wordDiff(before: string, after: string): { before: Piece[]; after: Piece[] } {
  const [a, b] = [tokens(before), tokens(after)];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const [n, m] = [a.length - start - end, b.length - start - end];
  const [goneA, goneB] = [new Array<boolean>(a.length).fill(false), new Array<boolean>(b.length).fill(false)];
  goneA.fill(true, start, start + n);
  goneB.fill(true, start, start + m);
  if (n * m > 0 && n * m <= MOST) {
    const best = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i]![j] = a[start + i] === b[start + j] ? best[i + 1]![j + 1]! + 1 : Math.max(best[i + 1]![j]!, best[i]![j + 1]!);
    for (let i = 0, j = 0; i < n && j < m; ) {
      if (a[start + i] === b[start + j]) goneA[start + i++] = goneB[start + j++] = false;
      else if (best[i + 1]![j]! >= best[i]![j + 1]!) i++;
      else j++;
    }
  }
  return { before: pieces(a, goneA), after: pieces(b, goneB) };
}

/** Markdown as a person reads it: the words, with a dot before each point of a list. */
export const readable = (markdown: string): string =>
  partsOf(markdown)
    .map((part) => (part.type === "list" ? part.words.split("\n").map((line) => `• ${line}`).join("\n") : part.type === "image" ? `Picture: ${part.words.trim()}` : part.words))
    .join("\n\n");

const wordsIn = (text: Text | null | undefined): string => (text?.paragraphs ?? []).map((paragraph) => `${paragraph.list ? "• " : ""}${paragraph.runs.map((run) => run.t).join("")}`).join("\n");

/** What an element of the slide says, for one whose page's old words were not kept. */
export function readableElement(element: Element): string {
  switch (element.type) {
    case "group":
      return element.children.map(readableElement).filter(Boolean).join("\n\n");
    case "table":
      return element.rows.map((row) => row.cells.map((cell) => wordsIn(cell.text)).join(" ")).join("\n");
    case "code":
      return element.code;
    case "math":
      return element.latex;
    case "image":
      return `Picture: ${element.alt ?? ""} ${(element.src.split("/").pop() ?? "").replace(/\.\w+$/, "")}`;
    default:
      return wordsIn((element as { text?: Text | null }).text);
  }
}
