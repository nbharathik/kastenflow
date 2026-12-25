// The names of a page's blocks (block-name.ts), looked up and given.

import type { Node } from "@milkdown/kit/prose/model";
import type { EditorState, Transaction } from "@milkdown/kit/prose/state";

import { isName, isNameLine, typedName } from "./block-name";

/** How much of a block's words a list or a link shows. */
export const MOST_WORDS = 80;

/** Blocks that hold no name: the line across the page, and what lays blocks side by side. */
const NAMELESS = new Set(["hr", "columns", "column", "block_name_line"]);
/** What is drawn as a block of its own only while it stands alone in its paragraph. */
const SOLE = new Set(["wiki_link", "image"]);

/** The line of a block that a name goes at the end of; null when the name goes on a line under the block. */
function lineOf(node: Node, pos: number): { line: Node; pos: number } | null {
  if (node.type.name === "list_item") return node.firstChild?.isTextblock ? { line: node.firstChild, pos: pos + 1 } : null;
  if (node.type.name === "heading") return { line: node, pos };
  if (node.type.name !== "paragraph" || (node.childCount === 1 && SOLE.has(node.firstChild!.type.name))) return null;
  return { line: node, pos };
}

function nameAtEnd(line: Node): string | null {
  const last = line.lastChild;
  if (isName(last)) return String(last!.attrs.name);
  return last?.isText && !last.marks.length && (line.type.name === "paragraph" || line.type.name === "heading") ? typedName(last.text ?? "") : null;
}

function nameUnder(doc: Node, after: number): string | null {
  const next = doc.resolve(after).nodeAfter;
  if (isNameLine(next)) return String(next!.attrs.name);
  return next?.type.name === "paragraph" && next.childCount === 1 && next.firstChild!.isText && next.textContent.startsWith("^") ? typedName(next.textContent) : null;
}

/** The name of the block at `pos`, if it has one. */
export function nameOf(doc: Node, pos: number): string | null {
  const node = doc.nodeAt(pos);
  if (!node) return null;
  const at = lineOf(node, pos);
  return (at && nameAtEnd(at.line)) ?? nameUnder(doc, pos + node.nodeSize);
}

/** Whether the block at `pos` can be given a name: it says something, and a line in the file can carry it. */
export function canName(doc: Node, pos: number): boolean {
  const node = doc.nodeAt(pos);
  if (!node?.isBlock || NAMELESS.has(node.type.name)) return false;
  const line = lineOf(node, pos);
  if (!line) return node.type.name !== "list_item";
  return line.line.content.size > 0 && !(line.line.childCount === 1 && isName(line.line.firstChild));
}

/** Every name on the page, in small letters: a link finds one in any case. */
export function namesOn(doc: Node): Set<string> {
  const names = new Set<string>();
  doc.descendants((node) => {
    if (isName(node) || isNameLine(node)) names.add(String(node.attrs.name).toLowerCase());
    const typed = node.isTextblock ? nameAtEnd(node) : null;
    if (typed) names.add(typed.toLowerCase());
  });
  return names;
}

const LETTERS = "0123456789abcdefghijklmnopqrstuvwxyz";

export function newName(taken: ReadonlySet<string>): string {
  for (;;) {
    const name = [...crypto.getRandomValues(new Uint32Array(6))].map((n) => LETTERS[n % LETTERS.length]).join("");
    if (!taken.has(name)) return name;
  }
}

/** The name of the block at `pos`, and the step that gives it one when it has none (null when it has, or can have none). */
export function named(state: EditorState, pos: number): { name: string; tr: Transaction | null } | null {
  const { doc, schema } = state;
  const has = nameOf(doc, pos);
  if (has) return { name: has, tr: null };
  if (!canName(doc, pos)) return null;
  const node = doc.nodeAt(pos)!;
  const name = newName(namesOn(doc));
  const at = lineOf(node, pos);
  const tr = at
    ? state.tr.insert(at.pos + at.line.nodeSize - 1, schema.nodes.block_name!.create({ name, before: " " }))
    : state.tr.insert(pos + node.nodeSize, schema.nodes.block_name_line!.create({ name }));
  return { name, tr };
}

/** Where the block called `name` starts, in any case; null when the page has none. */
export function findNamed(doc: Node, name: string): number | null {
  const wanted = name.replace(/^\^/, "").toLowerCase();
  let found: number | null = null;
  doc.descendants((node, pos, parent, index) => {
    if (found !== null) return false;
    if (isNameLine(node) && String(node.attrs.name).toLowerCase() === wanted) {
      const above = index > 0 ? parent!.child(index - 1) : null;
      found = above ? pos - above.nodeSize : pos;
    } else if (node.isTextblock && nameAtEnd(node)?.toLowerCase() === wanted) {
      const own = parent?.type.name === "list_item" && index === 0;
      const alone = node.childCount === 1 && node.textContent.startsWith("^") && index > 0;
      found = own ? pos - 1 : alone ? pos - parent!.child(index - 1).nodeSize : pos;
    }
    return found === null;
  });
  return found;
}

/** The first words of a block, plain and on one line. */
export function wordsOfBlock(node: Node): string {
  // A callout or a toggle reads as its title, or as its first line; a list item as its own line.
  const line = /^(?:list_item|toggle|callout)$/.test(node.type.name) ? ([...node.children].find((child) => child.content.size > 0) ?? node) : node;
  const words = line
    .textBetween(0, line.content.size, " ", (leaf) => {
      if (leaf.type.name === "wiki_link") return String(leaf.attrs.value).replace(/^.*\|/, "");
      return leaf.type.name === "math_inline" ? String(leaf.attrs.value) : leaf.type.name === "hardbreak" ? " " : "";
    })
    .replace(/\s+/g, " ")
    .trim();
  const text = isNameLine(line) ? "" : words.replace(/(^| )\^[A-Za-z0-9-]+$/, "");
  return text.length > MOST_WORDS ? `${text.slice(0, MOST_WORDS).trimEnd()}…` : text;
}
