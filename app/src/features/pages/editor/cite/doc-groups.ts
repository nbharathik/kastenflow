// The citations of a page, found in the editor's document and not in the file:
// each text block's words are read with code, links, math and other inline
// pieces replaced by a stand-in character, so a bracket inside any of them is
// never taken for a citation, and each group is given in document positions.
// The page's Markdown is not touched by any of this.

import type { Node } from "@milkdown/kit/prose/model";
import type { Transaction } from "@milkdown/kit/prose/state";

import type { Span } from "../changed-span";
import { citationGroups } from "./scan";

/** One key in a group. */
export interface DocItem {
  key: string;
  /** The `@`, or the `-` before it, and the stretch of the key itself. */
  at: number;
  from: number;
  to: number;
  suppress: boolean;
}

/** A `[...]` with citations in it, in document positions: `from` is the `[` and `to` is just after the `]`. */
export interface DocGroup {
  from: number;
  to: number;
  /** The group's text as written, brackets included. */
  source: string;
  items: DocItem[];
}

/** Stands for what is not words: an atom, or text inside code or a link. */
const OBJECT = "￼";
const MASKED_MARKS = new Set(["inlineCode", "link", "code_inline", "inline_code"]);

/** The words of a text block and where each of its characters is in the document. */
export function wordsOf(block: Node, pos: number): { text: string; at: number[] } {
  let text = "";
  const at: number[] = [];
  block.forEach((child, offset) => {
    const start = pos + 1 + offset;
    if (child.isText) {
      const value = child.text!;
      const masked = child.marks.some((mark) => MASKED_MARKS.has(mark.type.name));
      for (let i = 0; i < value.length; i++) at.push(start + i);
      text += masked ? OBJECT.repeat(value.length) : value;
    } else {
      at.push(start);
      text += OBJECT;
    }
  });
  return { text, at };
}

/** Every citation group in the document, in order; only those in the blocks between `from` and `to` when given. */
export function scanDoc(doc: Node, from = 0, to = doc.content.size): DocGroup[] {
  const out: DocGroup[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.spec.code || !node.textContent.includes("@")) return false;
    const { text, at } = wordsOf(node, pos);
    for (const group of citationGroups(text)) {
      const source = text.slice(group.from, group.to);
      // A group with a stand-in inside it holds something that is not words: leave it as it is.
      if (source.includes(OBJECT)) continue;
      out.push({
        from: at[group.from]!,
        to: at[group.to - 1]! + 1,
        source,
        items: group.items.map((i) => ({ key: i.key, at: at[i.at]!, from: at[i.keyFrom]!, to: at[i.keyTo - 1]! + 1, suppress: i.suppress })),
      });
    }
    return false;
  });
  return out;
}

/** `old` groups after a change: those outside `span` (the changed blocks of `tr.doc`) moved along, those inside read again. */
export function rescanGroups(old: readonly DocGroup[], tr: Transaction, span: Span): DocGroup[] {
  const map = (p: number) => tr.mapping.map(p, 1);
  const [before, after]: [DocGroup[], DocGroup[]] = [[], []];
  for (const g of old) {
    const from = map(g.from);
    const to = map(g.to);
    if (from >= span.from && to <= span.to) continue;
    // One above the change is where it was.
    const moved = from === g.from && to === g.to ? g : { from, to, source: g.source, items: g.items.map((i) => ({ ...i, at: map(i.at), from: map(i.from), to: map(i.to) })) };
    (from < span.from ? before : after).push(moved);
  }
  return [...before, ...scanDoc(tr.doc, span.from, span.to), ...after];
}

/** The group the position `pos` is in or right beside, if any. */
export const groupAt = (groups: readonly DocGroup[], pos: number): DocGroup | undefined => groups.find((g) => pos >= g.from && pos <= g.to);
