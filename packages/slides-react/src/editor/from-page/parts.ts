// The blocks of a page as the person sees them (a list is one, and so is a quote), and what each is made of: the items of a list, the rows
// of a table, the lines of code, the sentences of a paragraph. Two pages are compared by these, so that a page written with other marks
// for the same thing (`*` for `-`) has not changed.

import { pageParts } from "@kasten-slides/wasm";
import type { Block, Run } from "@kasten-slides/wasm";

export interface Part {
  /** What it is: the type of its first block, or `list`. */
  type: string;
  /** How many blocks (an item of a list is one) come before it in the page. */
  at: number;
  /** The line of the page's body it starts on. */
  line: number;
  markdown: string;
  /** The same for two parts that say the same with the same marks. */
  key: string;
  /** Its words, for telling how alike two parts are. */
  words: string;
  /** What it is made of, each as a key; empty for what is one thing (a picture, a formula). */
  pieces: string[];
  /** Its Markdown with only the pieces from `from` up to `to`. */
  cut(from: number, to: number): string;
}

/** A diagram that a page shows, by its file's name: the page may name it by its whole path or by the end of it, and it is the same one either way. */
const diagramIn = (markdown: string): string | undefined => /^!\[\[(?:[^\]|]*\/)?([^\]|/]+\.drawio)(?:\.svg)?(?:\|[^\]]*)?\]\]$/i.exec(markdown.trim())?.[1]?.toLowerCase();

const plain = (runs: readonly Run[]): string => runs.map((run) => run.t).join("");

/** The start of an item of a list, as the engine reads one. */
const ITEM = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?=[ \t]|$)/;

export function wordsOfBlock(block: Block): string {
  switch (block.type) {
    case "code":
      return block.code;
    case "math":
      return block.latex;
    case "image":
      // A picture is told by what it is called: its folder and its kind say nothing.
      return `${block.alt} ${(block.src.split("/").pop() ?? "").replace(/\.\w+$/, "")}`;
    case "table":
      return block.rows.map((row) => row.map(plain).join(" ")).join("\n");
    case "rule":
      return "";
    default:
      return plain(block.runs);
  }
}

/** The blocks of a list from its own first level, so that an item taken out of a deeper one is still the same. */
function levelled(blocks: readonly Block[]): Block[] {
  const least = Math.min(...blocks.map((block) => (block.type === "item" ? block.level : 0)));
  return blocks.map((block) => (block.type === "item" ? { ...block, level: block.level - least } : block));
}

/** An item without its level: that depends on what stands over it. */
const itemKey = (block: Block): string => JSON.stringify(block.type === "item" ? { ...block, level: 0 } : block);

function pieces(blocks: readonly Block[], markdown: string): Pick<Part, "pieces" | "cut"> {
  const [first] = blocks;
  const lines = markdown.split("\n");
  if (first?.type === "item") {
    const starts = lines.flatMap((line, at) => (ITEM.test(line) ? [at] : []));
    // Something in the list that looks like an item and is none: it is taken whole.
    if (starts.length !== blocks.length) return { pieces: [], cut: () => markdown };
    return { pieces: blocks.map(itemKey), cut: (from, to) => lines.slice(starts[from], starts[to] ?? lines.length).join("\n").trimEnd() };
  }
  if (first?.type === "table" && lines.length === first.rows.length + 1) {
    return { pieces: first.rows.slice(1).map((row) => JSON.stringify(row)), cut: (from, to) => [...lines.slice(0, 2), ...lines.slice(from + 2, to + 2)].join("\n") };
  }
  if (first?.type === "code") {
    const inner = first.code.split("\n");
    return { pieces: inner, cut: (from, to) => [lines[0], ...inner.slice(from, to), /^\s*(`+|~+)/.exec(lines[0] ?? "")?.[1] ?? "```"].join("\n") };
  }
  if (first?.type === "paragraph") {
    const sentences = markdown.split(/(?<=[.!?\u2026])\s+/);
    return { pieces: sentences, cut: (from, to) => sentences.slice(from, to).join(" ") };
  }
  return { pieces: [], cut: () => markdown };
}

/** The parts of a page's body (or of what was taken from it), in order. Dividers say nothing and are left out. */
export function partsOf(body: string): Part[] {
  const lines = body.split(/\r?\n/);
  return pageParts(body)
    .filter(({ blocks }) => blocks[0]?.type !== "rule")
    .map(({ line, end, at, blocks }) => {
      const markdown = lines.slice(line, end).join("\n").trimEnd();
      const type = blocks[0]?.type === "item" ? "list" : (blocks[0]?.type ?? "");
      return { type, at, line, markdown, key: diagramIn(markdown) ?? JSON.stringify(levelled(blocks)), words: blocks.map(wordsOfBlock).join("\n"), ...pieces(blocks, markdown) };
    });
}
