// The page as Markdown to look at and not to save: what draws from the words
// while they are typed cannot wait for a save, which reads what it wrote back
// to be sure of every byte. A block that did not change is as it was read, or
// as it was written the last time, so a letter costs the one block it is in.

import type { Node } from "@milkdown/kit/prose/model";

import type { MarkdownCodec, Snapshot } from "../markdown/codec";
import { isBlank } from "../markdown/codec";

/** Reads a page's blocks as Markdown, each once for as long as it stays as it is. */
export function quickWords(codec: MarkdownCodec<Node>): (snapshot: Snapshot<Node>, blocks: readonly Node[]) => string {
  let written = new WeakMap<Node, string>();
  let known: Snapshot<Node>["units"] | null = null;
  return (snapshot, blocks) => {
    if (snapshot.units !== known) {
      known = snapshot.units;
      written = new WeakMap();
      snapshot.units.forEach((unit, i) => {
        // A list still being pasted is in several pieces: written afresh, whole.
        if (unit.nodes.length === 1 && !unit.joins && !snapshot.units[i + 1]?.joins) written.set(unit.nodes[0]!, unit.src);
      });
    }
    const out: string[] = [];
    for (const block of blocks) {
      if (isBlank(codec, block)) continue;
      let words = written.get(block);
      if (words === undefined) written.set(block, (words = codec.serialize([block]).trim()));
      out.push(words);
    }
    // What links and footnotes refer to is shown nowhere, and the words need it.
    if (snapshot.context !== "") out.push(snapshot.context);
    return `${out.join("\n\n")}\n`;
  };
}
