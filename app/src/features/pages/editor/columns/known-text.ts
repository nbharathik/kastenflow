// The Markdown a block was read from, remembered by the block itself, so that
// one that goes into a column or comes out of one is written with the bytes it
// had. A page's own blocks are remembered as it opens; the blocks in its
// columns only when one of them is met somewhere else, which reads their text
// once more. A block that was edited is another node, and knows nothing.

import type { Node } from "@milkdown/kit/prose/model";

const texts = new WeakMap<Node, string>();
/** Blocks in columns whose texts have not been looked up yet, and what looks them up. */
const waiting = new WeakMap<Node, () => void>();

/** The text is kept with plain line ends, as the editor writes a block: the save gives all of them the page's own. */
export function rememberText(node: Node, text: string): void {
  texts.set(node, text.replace(/\r\n/g, "\n"));
}

/** `find` remembers the text of each of `nodes`; it is called when the first is asked for. */
export function rememberLater(nodes: readonly Node[], find: () => void): void {
  let found = false;
  const once = () => {
    if (found) return;
    found = true;
    for (const node of nodes) waiting.delete(node);
    find();
  };
  for (const node of nodes) waiting.set(node, once);
}

/** The Markdown `node` was read from, or null when it is new or was changed. */
export function knownText(node: Node): string | null {
  waiting.get(node)?.();
  return texts.get(node) ?? null;
}

/**
 * `nodes` as Markdown: those with a text of their own in it, the others as
 * `write` has them. Null when none has one, or when blocks would run into each
 * other that way (two lists become one), told by reading it back with `parse`.
 */
export function withKnownTexts(nodes: readonly Node[], write: (nodes: Node[]) => string, parse: (markdown: string) => Node[], blank: (node: Node) => boolean): string | null {
  const shown = nodes.filter((node) => !blank(node));
  const known = shown.map(knownText);
  if (known.every((text) => text === null)) return null;
  const pieces: string[] = [];
  let run: Node[] = [];
  const flush = () => {
    if (run.length > 0) pieces.push(write(run).trim());
    run = [];
  };
  shown.forEach((node, i) => {
    const text = known[i];
    if (text === null || text === undefined) return void run.push(node);
    flush();
    pieces.push(text);
  });
  flush();
  const whole = pieces.join("\n\n");
  if (shown.length === 1) return whole;
  try {
    const got = parse(whole).filter((node) => !blank(node));
    return got.length === shown.length && got.every((node, i) => node.type === shown[i]!.type) ? whole : null;
  } catch {
    return null;
  }
}
