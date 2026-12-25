// What a page says, apart from how its file spells it.

import { Fragment, type Mark, type Node } from "@milkdown/kit/prose/model";

import { holdsOnlyName } from "./blocks/block-name";

/** Attributes that say how something is written, or are worked out from the rest of the page. */
export const SPELLING = new Set(["spread", "label", "listType", "id", "marker", "dollars", "before"]);

const isBlankLine = (node: Node) => node.type.name === "paragraph" && (node.childCount === 0 || holdsOnlyName(node));

const attrsOf = (of: Node | Mark) => JSON.stringify(Object.entries(of.attrs).filter(([name]) => !SPELLING.has(name)));

/** What a block says, as text to compare: spacing of lists, ids and empty lines aside. */
export function outline(node: Node): string {
  if (node.isText) return JSON.stringify([node.marks.map((m) => m.type.name + attrsOf(m)).sort(), node.text]);
  return `${node.type.name}${attrsOf(node)}${node.marks.map((m) => m.type.name + attrsOf(m)).sort().join()}(${childrenOf(node).map(outline).join()})`;
}

function childrenOf(node: Node, blank = false): Node[] {
  const kids: Node[] = [];
  node.forEach((kid) => void ((!blank && isBlankLine(kid)) || kids.push(kid)));
  return kids;
}

/** Whether two runs of blocks say the same: spacing of lists, ids and empty lines aside. */
export function sameContent(a: readonly Node[], b: readonly Node[]): boolean {
  const text = (nodes: readonly Node[]) => nodes.filter((n) => !isBlankLine(n)).map(outline).join("\n");
  return text(a) === text(b);
}

/** Whether two runs of blocks are the same kinds of blocks, standing in each other the same way; whatever is written in them. */
export function sameBlocks(a: readonly Node[], b: readonly Node[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((node, i) => node.type === b[i]!.type && (node.isTextblock || sameBlocks(childrenOf(node), childrenOf(b[i]!))));
}

/** Whether an item of a list stands in `node`: what is in it is written close together, without empty lines. */
export const hasItems = (node: Node): boolean => {
  let found = node.type.name === "list_item";
  node.forEach((kid) => void (found ||= !kid.isTextblock && kid.type.name !== "table" && hasItems(kid)));
  return found;
};

/** Whether a list holds nothing but lines of words, and lists of them. */
export const hasLinesOnly = (list: Node): boolean => {
  let only = true;
  const kinds = new Set(["paragraph", "list_item", "bullet_list", "ordered_list"]);
  list.descendants((node) => (node.isBlock && (only &&= kinds.has(node.type.name)), only && !node.isTextblock));
  return only;
};

/** `node` with an empty line between the blocks of every item in it. */
export function spacedOut(node: Node): Node {
  if (node.isTextblock || node.isLeaf) return node;
  const content = Fragment.from(childrenOf(node, true).map(spacedOut));
  return node.type.create("spread" in node.attrs ? { ...node.attrs, spread: true } : node.attrs, content, node.marks);
}

/** `line` without line breaks at its end, which Markdown reads as a backslash. */
function withoutLastBreaks(line: Node): Node {
  let end = line.childCount;
  while (end > 0 && line.child(end - 1).type.name === "hardbreak") end--;
  return end === line.childCount ? line : line.copy(Fragment.from(Array.from({ length: end }, (_, i) => line.child(i))));
}

/** `node` without the empty lines in it, which Markdown has no way to say; one stays where a block holds nothing
 * else, and as the first line of an item, which is the item's own. */
export function withoutBlankLines(node: Node): Node {
  // A name whose words are gone would be written as a line alone, and name the block above.
  if (holdsOnlyName(node)) return node.copy(Fragment.empty);
  if (node.isTextblock) return withoutLastBreaks(node);
  // A cell can end in a break: `a<br>`.
  if (node.isLeaf || node.type.spec.tableRole === "cell" || node.type.spec.tableRole === "header_cell") return node;
  const kids: Node[] = [];
  let changed = false;
  node.forEach((kid, _offset, index) => {
    if (isBlankLine(kid) && node.childCount > 1 && !(node.type.name === "list_item" && index === 0)) {
      changed = true;
      return;
    }
    const next = node.type.name === "list_item" && index === 0 && holdsOnlyName(kid) ? kid : withoutBlankLines(kid);
    if (next !== kid) changed = true;
    kids.push(next);
  });
  if (!changed) return node;
  if (kids.length === 0 || !node.type.validContent(Fragment.from(kids))) kids.push(node.type.schema.nodes.paragraph!.create());
  return node.copy(Fragment.from(kids));
}
