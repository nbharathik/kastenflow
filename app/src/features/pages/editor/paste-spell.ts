// What is still to come of a large formatted paste, as Markdown: the note
// writes it while the paste goes in, so that a crash loses none of it. It is
// written a little at a time as well, a long table or list by its rows or items,
// and put together.

import { Fragment, type Node } from "@milkdown/kit/prose/model";

import type { MarkdownCodec } from "../markdown/lossless";
import { isList } from "./clipboard/fit";

/** Blocks that are written together: one, or lists next to each other, which only then stay two. */
export interface Run {
  from: number;
  to: number;
  src: string;
}

export interface Spelling {
  /** Writes some more of what stands from `nodes[from]` on; false when all of that is written. */
  more(from: number): boolean;
  /** The runs from the one `nodes[from]` stands in on, all of them written. */
  runs(from: number): Run[];
}

/** What stands between two pieces of such a block; a table's rows are lines. */
const BETWEEN: Record<string, (node: Node) => string> = {
  table: () => "\n",
  blockquote: () => "\n>\n",
  bullet_list: (list) => (list.attrs.spread ? "\n\n" : "\n"),
  ordered_list: (list) => (list.attrs.spread ? "\n\n" : "\n"),
};

/** The first `end` of `nodes`, written about `size` at a time as `weigh` tells it. */
export function spelling(codec: MarkdownCodec<Node>, nodes: readonly Node[], end: number, weigh: (node: Node) => number, size: number): Spelling {
  const runs: (Run & { pieces: string[]; at: number; done: boolean })[] = [];
  for (let i = 0; i < end; i++) {
    const last = runs.at(-1);
    if (last && isList(nodes[i]) && isList(nodes[i - 1])) last.to = i + 1;
    else runs.push({ from: i, to: i + 1, src: "", pieces: [], at: 0, done: false });
  }

  /** The next rows or items of `block`, as they stand in it. */
  const piece = (block: Node, from: number): { src: string; to: number } => {
    const children: Node[] = [];
    let to = from;
    for (let weight = 0; to < block.childCount && weight < size; to++) {
      children.push(block.child(to));
      weight += weigh(block.child(to));
    }
    const table = block.type.name === "table";
    // Every piece of a table is written with the head, and the lines of that are left out again.
    const rows = table && from > 0 ? [block.child(0), ...children] : children;
    const attrs = from > 0 && "order" in block.attrs ? { ...block.attrs, order: Number(block.attrs.order) + from } : block.attrs;
    const src = codec.serialize([block.type.create(attrs, Fragment.from(rows))]).trim();
    return { src: table && from > 0 ? src.split("\n").slice(2).join("\n") : src, to };
  };

  const write = (run: (typeof runs)[number]) => {
    const block = nodes[run.from]!;
    const between = run.to - run.from === 1 ? BETWEEN[block.type.name] : undefined;
    if (between && block.childCount > 1) {
      const { src, to } = piece(block, run.at);
      run.pieces.push(src);
      run.at = to;
      if (to < block.childCount) return;
      run.src = run.pieces.join(between(block));
    } else run.src = codec.serialize(nodes.slice(run.from, run.to)).trim();
    run.pieces = [];
    run.done = true;
  };

  const wanted = (from: number) => runs.filter((run) => run.to > from);
  return {
    more(from) {
      const next = wanted(from).find((run) => !run.done);
      if (next) write(next);
      return next !== undefined;
    },
    runs(from) {
      const all = wanted(from);
      for (const run of all) while (!run.done) write(run);
      return all;
    },
  };
}
