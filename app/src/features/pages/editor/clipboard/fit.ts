// Where pasted blocks meet the line the caret is in. A paragraph goes on in
// that line; a list, a callout or a table stands on its own, so that its first
// words never slip into the words before the caret. In a cell or a title, which
// hold one line, everything becomes that line.

import { Fragment, Slice, type Node, type ResolvedPos, type Schema } from "@milkdown/kit/prose/model";

import { isTitle } from "../blocks/titles";

export const isList = (node: Node | null | undefined) => node?.type.name === "bullet_list" || node?.type.name === "ordered_list";

/** Blocks as a slice for a caret at `$from`. */
export function fitted(content: Fragment, $from: ResolvedPos): Slice {
  const first = content.firstChild;
  const last = content.lastChild;
  if (!first || !last || first.isInline) return new Slice(content, 0, 0);
  const line = (node: Node) => (node.type.name === "paragraph" && node.content.size > 0 ? 1 : 0);
  // One heading or paragraph into a line that has words: only its words.
  if (content.childCount === 1 && first.isTextblock && !first.type.spec.code) return new Slice(content, line(first) || $from.parent.content.size > 0 ? 1 : 0, line(first) || $from.parent.content.size > 0 ? 1 : 0);
  // A list into an item: its items go on after this one. When the item has words, an empty item takes their place in what is pasted.
  const inItem = $from.depth > 1 && $from.node(-1).type.name === "list_item" && $from.index(-1) === 0;
  if (inItem && isList(first) && content.childCount === 1 && first.firstChild?.firstChild?.type.name === "paragraph") {
    const { paragraph, list_item } = first.type.schema.nodes;
    const all = $from.parentOffset > 0 ? first.copy(Fragment.from(list_item!.create(null, paragraph!.create())).append(first.content)) : first;
    return new Slice(Fragment.from(all), 3, 1);
  }
  return new Slice(content, $from.parent.content.size > 0 ? line(first) : 0, $from.parentOffset < $from.parent.content.size ? line(last) : 0);
}

/** Whether the caret is where only one line of text can be. */
export const holdsOneLine = ($pos: ResolvedPos): boolean => isTitle($pos.parent) || ($pos.depth > 0 && /cell/.test(String($pos.node(-1).type.spec.tableRole)));

/** Everything in `slice` as the inline content of one line: its blocks a line break apart, or a space in a title. */
export function asOneLine(schema: Schema, slice: Slice, title: boolean): Fragment {
  const parts: Node[] = [];
  const gap = () => (title ? schema.text(" ") : schema.nodes.hardbreak!.create());
  const add = (node: Node) => {
    if (node.isInline) {
      if (title && node.type.name === "hardbreak") parts.push(schema.text(" "));
      else parts.push(node);
      return;
    }
    if (node.isTextblock) {
      if (parts.length > 0 && node.content.size > 0) parts.push(gap());
      if (node.type.spec.code) node.textContent.split("\n").forEach((text, i) => void (i > 0 && parts.push(gap()), text && parts.push(schema.text(text))));
      else node.forEach(add);
      return;
    }
    node.forEach(add);
  };
  slice.content.forEach(add);
  return Fragment.fromArray(parts);
}
