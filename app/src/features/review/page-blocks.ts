// A page's change block by block, for reading it as the page looks: which
// paragraphs, list lines, tables and code a change kept, took out and put in.

import { alignSequences } from "../pages/markdown/align";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { splitLines, type LineKind } from "./diff";

/** A page's text without its frontmatter; null stays null, for a page that was not there. */
export const bodyOf = (text: string | null) => (text === null ? null : splitFrontmatter(text).body);

export interface Run {
  kind: LineKind;
  /** The run's Markdown, whole blocks. */
  markdown: string;
  /** Blocks in it. */
  blocks: number;
}

/** Unchanged blocks kept on each side of a change, so it is read in its place. */
const AROUND = 1;

const FENCE = /^\s*(```|~~~)/;
/** Lines that are a block each: headings and list lines. */
const ALONE = /^(#{1,6}\s|\s*([-*+]|\d+[.)])\s)/;

/** The page's blocks as they are written: a fence, a table or a paragraph whole, headings and list lines one by one. */
export function blocksIn(body: string | null): string[] {
  const out: string[] = [];
  let open: string[] = [];
  const close = () => {
    if (open.length) out.push(open.join("\n"));
    open = [];
  };
  let fence = false;
  for (const line of splitLines(body)) {
    if (fence || FENCE.test(line)) {
      if (!fence) close();
      open.push(line);
      if (FENCE.test(line)) fence = !fence;
      if (!fence) close();
    } else if (line.trim() === "") close();
    else if (ALONE.test(line)) {
      close();
      out.push(line);
    } else open.push(line);
  }
  close();
  return out;
}

const isItem = (block: string) => /^\s*([-*+]|\d+[.)])\s/.test(block);

/** Blocks as one text again: list lines stay together, everything else is apart. */
const joined = (blocks: string[]) => blocks.reduce((text, block, i) => (i === 0 ? block : `${text}${isItem(block) && isItem(blocks[i - 1]!) ? "\n" : "\n\n"}${block}`), "");

/** The change as runs of kept, removed and added blocks. Kept blocks far from any change are left out: their run has no text, only its count. */
export function blockRuns(before: string | null, after: string | null): Run[] {
  const [a, b] = [blocksIn(before), blocksIn(after)];
  const match = alignSequences(a, b, (x, y) => x === y);
  const steps: { kind: LineKind; text: string }[] = [];
  let j = 0;
  a.forEach((text, i) => {
    const to = match[i]!;
    if (to < 0) return void steps.push({ kind: "del", text });
    for (; j < to; j++) steps.push({ kind: "add", text: b[j]! });
    steps.push({ kind: "same", text });
    j++;
  });
  for (; j < b.length; j++) steps.push({ kind: "add", text: b[j]! });

  const groups: { kind: LineKind; blocks: string[] }[] = [];
  for (const { kind, text } of steps) {
    const last = groups.at(-1);
    if (last?.kind === kind) last.blocks.push(text);
    else groups.push({ kind, blocks: [text] });
  }
  return groups.flatMap(({ kind, blocks }, i): Run[] => {
    const run = (part: string[]): Run => ({ kind, markdown: joined(part), blocks: part.length });
    if (kind !== "same") return [run(blocks)];
    const head = i === 0 ? 0 : AROUND;
    const tail = i === groups.length - 1 ? 0 : AROUND;
    const hidden = blocks.length - head - tail;
    if (hidden <= 0) return [run(blocks)];
    return [head > 0 ? run(blocks.slice(0, head)) : null, { kind, markdown: "", blocks: hidden }, tail > 0 ? run(blocks.slice(-tail)) : null].filter((r) => r !== null);
  });
}
