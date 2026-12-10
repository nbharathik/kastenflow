// A to-do whose text starts with a space is written by the serializer as
// `-  [ ] text`, which reads back as a plain bullet whose text is "[ ] text".
// The space has no meaning in Markdown (the line's text starts after the
// checkbox), so it is left out of what is written; the page in the editor is
// not touched.

import { Fragment, type Node } from "@milkdown/kit/prose/model";

const isTask = (node: Node) => node.type.name === "list_item" && typeof node.attrs.checked === "boolean";

/** `paragraph` without the white space its text starts with. */
function trimmed(paragraph: Node): Node {
  const first = paragraph.firstChild;
  if (!first?.isText || !/^\s/.test(first.text ?? "")) return paragraph;
  const text = (first.text ?? "").replace(/^\s+/, "");
  const rest: Node[] = [];
  paragraph.forEach((child, _offset, index) => {
    if (index > 0) rest.push(child);
  });
  return paragraph.copy(Fragment.from(text ? [first.type.schema.text(text, first.marks), ...rest] : rest));
}

/** `node` with every to-do's first paragraph trimmed at the start; the same node when none needs it. */
export function withoutTaskSpace(node: Node): Node {
  if (node.isLeaf || node.isText) return node;
  let changed = false;
  const children: Node[] = [];
  node.forEach((child, _offset, index) => {
    const next = isTask(node) && index === 0 && child.type.name === "paragraph" ? trimmed(child) : withoutTaskSpace(child);
    if (next !== child) changed = true;
    children.push(next);
  });
  return changed ? node.copy(Fragment.from(children)) : node;
}
