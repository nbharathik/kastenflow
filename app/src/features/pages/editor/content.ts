// What a page says, apart from how its file spells it.

import { Fragment, type Mark, type Node } from "@milkdown/kit/prose/model";

import { holdsOnlyName } from "./blocks/block-name";

/** Attributes that say how something is written, or are worked out from the rest of the page. */
const SPELLING = new Set(["spread", "label", "listType", "id", "marker", "dollars", "before"]);

const isBlankLine = (node: Node) => node.type.name === "paragraph" && (node.childCount === 0 || holdsOnlyName(node));

const attrsOf = (of: Node | Mark) => JSON.stringify(Object.entries(of.attrs).filter(([name]) => !SPELLING.has(name)));

function outline(node: Node): string {
  if (node.isText) return JSON.stringify([node.marks.map((m) => m.type.name + attrsOf(m)).sort(), node.text]);
  return `${node.type.name}${attrsOf(node)}${node.marks.map((m) => m.type.name + attrsOf(m)).sort().join()}(${childrenOf(node).map(outline).join()})`;
}

function childrenOf(node: Node): Node[] {
  const kids: Node[] = [];
  node.forEach((kid) => void (isBlankLine(kid) || kids.push(kid)));
  return kids;
}

/** Whether two runs of blocks say the same: spacing of lists, ids and empty lines aside. */
export function sameContent(a: readonly Node[], b: readonly Node[]): boolean {
  const text = (nodes: readonly Node[]) => nodes.filter((n) => !isBlankLine(n)).map(outline).join("\n");
  return text(a) === text(b);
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
