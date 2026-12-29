// What is done to a page with views in it as a whole: put one in (in place of
// the links it is made from, if they are named), and turn one back into the
// list of links it is in the file.

import { parserCtx, serializerCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Selection, type Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { makeForm, plainList, targetKey, type NewLink, type PagesKind, type Settings } from "../../../pages-view/form";

/** A view to put in the open page. */
export interface NewPagesView {
  kind: PagesKind;
  /** Links as they stand between the brackets: `Title` or `path|Title`. */
  links: readonly string[];
  /** Its settings, such as a `name`. */
  settings?: Settings;
  /** Blocks of the page (their places in the document) that the view takes the place of. The words after a link
   * that begins an item of a list go along with it; any other block that holds more than links stays as it is. */
  replace?: readonly { from: number; to: number }[];
}

/** What holds blocks of a page's own, and so a view: not a list item or a quote. */
export const VIEW_HOLDERS: ReadonlySet<string> = new Set(["doc", "column", "toggle", "callout"]);

const isBlank = (node: Node | null | undefined) => node?.type.name === "paragraph" && node.content.size === 0;

/** Whether a block says nothing but links to pages. */
function onlyLinks(node: Node): boolean {
  let links = 0;
  let other = false;
  node.descendants((child) => {
    if (child.type.name === "wiki_link" && !child.attrs.embed) links++;
    else if (child.isText ? child.text!.trim() !== "" : child.isLeaf && !child.isTextblock) other = true;
    else if (child.type.name === "list_item" && typeof child.attrs.checked === "boolean") other = true;
    return !other;
  });
  const task = node.type.name === "list_item" && typeof node.attrs.checked === "boolean";
  return links > 0 && !other && !task;
}

/** The link and the words after it, in an item of a list that is one line and begins with a link; null for anything else. */
function linkWithWords(node: Node): { link: string; line: Node } | null {
  const line = node.type.name === "list_item" && typeof node.attrs.checked !== "boolean" && node.childCount === 1 ? node.firstChild! : null;
  const first = line?.type.name === "paragraph" ? line.firstChild : null;
  return line && first?.type.name === "wiki_link" && !first.attrs.embed && line.childCount > 1 ? { link: String(first.attrs.value), line } : null;
}

/** The nearest place around `pos` where a view can stand: before the block that holds `pos`, or after it. */
function placeAround(doc: Node, pos: number): { before: number; after: number; node: Node } | null {
  const $pos = doc.resolve(pos);
  for (let depth = $pos.depth; depth >= 0; depth--) {
    if (!VIEW_HOLDERS.has($pos.node(depth).type.name)) continue;
    // A callout in a list is part of the list.
    if (Array.from({ length: depth }, (_, i) => $pos.node(i)).some((node) => !VIEW_HOLDERS.has(node.type.name) && node.type.name !== "columns")) continue;
    if (depth < $pos.depth) return { before: $pos.before(depth + 1), after: $pos.after(depth + 1), node: $pos.node(depth + 1) };
    const next = $pos.nodeAfter;
    // The title of a toggle or a callout stays its first line.
    if (next && !/_title$/.test(next.type.name)) return { before: pos, after: pos + next.nodeSize, node: next };
    return { before: pos, after: pos, node: doc };
  }
  return null;
}

/** The end of the page's text: empty lines after it stay after the view. */
function endOfPage(doc: Node): number {
  let pos = doc.content.size;
  for (let i = doc.childCount - 1; i >= 0 && isBlank(doc.child(i)); i--) pos -= doc.child(i).nodeSize;
  return pos;
}

/** `tr` with the view in it, selected; null when it cannot stand there. `write` gives the Markdown of a line. */
export function placePagesView(tr: Transaction, { kind, links, settings, replace = [] }: NewPagesView, at?: number, write?: (line: Node) => string): Transaction | null {
  const type = tr.doc.type.schema.nodes.pages_view;
  if (!type) return null;
  const words = new Map<string, string>();
  const spots = [...replace].sort((a, b) => a.from - b.from).filter(({ from, to }) => {
    const block = from >= 0 && from < tr.doc.content.size ? tr.doc.nodeAt(from) : null;
    if (!block?.isBlock || from + block.nodeSize !== to) return false;
    if (onlyLinks(block)) return true;
    const item = linkWithWords(block);
    const key = item && targetKey(item.link);
    const text = item && write?.(item.line);
    // Only where the words are sure to come along: with a link that goes in the view, and once.
    if (!key || words.has(key) || !links.some((link) => targetKey(link) === key) || !text?.startsWith(`[[${item.link}]]`)) return false;
    words.set(key, text.slice(item.link.length + 4));
    return true;
  });
  const items = links.map((link): NewLink => ({ link, words: words.get(targetKey(link)) ?? "" }));
  const node = type.create({ source: makeForm(kind, items, settings) });
  const first = replace.length > 0 ? Math.min(...replace.map((r) => r.from)) : at;
  const around = first === undefined ? null : placeAround(tr.doc, Math.min(Math.max(first, 0), tr.doc.content.size));
  // Where some links keep their words, the view follows the first of them.
  const kept = replace.length > 0 && spots[0]?.from !== first;
  const place = around === null ? endOfPage(tr.doc) : kept ? around.after : around.before;
  tr.insert(place, node);
  let view = place;
  for (const { from, to } of spots.reverse()) {
    const [start, end] = [tr.mapping.map(from, 1), tr.mapping.map(to, -1)];
    const steps = tr.steps.length;
    // With its list, when nothing else is in it.
    tr.deleteRange(start, end);
    for (const map of tr.mapping.maps.slice(steps)) view = map.map(view, 1);
  }
  if (tr.doc.nodeAt(view)?.type !== type) return null;
  return tr.setSelection(NodeSelection.create(tr.doc, view));
}

const contexts = new WeakMap<EditorView, Ctx>();
export const setPagesViewContext = (view: EditorView, ctx: Ctx): void => void contexts.set(view, ctx);

/** Set while a view made by hand is drawn for the first time, so that it asks which pages go in. */
let justMade = false;
export const isJustMade = (): boolean => justMade;

/** Puts a view in the page, as one step of its undo. Without `replace` it goes to the end of the page. False when the page cannot be changed. */
export function insertPagesView(view: EditorView, request: NewPagesView): boolean {
  if (!view.editable) return false;
  const ctx = contexts.get(view);
  const write = ctx && ((line: Node) => ctx.get(serializerCtx)(view.state.doc.type.create(null, line)).trim());
  const tr = placePagesView(view.state.tr, request, undefined, write);
  if (!tr) return false;
  view.dispatch(tr);
  return true;
}

/** "List of pages" in the slash menu: an empty view in place of the empty line the caret is in, or below its block, asking for pages. */
export function startPagesView(view: EditorView): boolean {
  const { state } = view;
  const around = placeAround(state.doc, state.selection.from);
  if (!around || !view.editable) return false;
  const { tr } = state;
  const empty = isBlank(around.node);
  const placed = placePagesView(tr, { kind: "list", links: [] }, empty ? around.before : around.after);
  if (!placed) return false;
  if (empty) placed.delete(placed.mapping.map(around.before, 1), placed.mapping.map(around.after, -1));
  const at = placed.selection.from;
  // Writing goes on below it.
  const below = at + placed.doc.nodeAt(at)!.nodeSize;
  if (!placed.doc.resolve(below).nodeAfter) placed.insert(below, state.schema.nodes.paragraph!.create());
  placed.setSelection(Selection.near(placed.doc.resolve(below), 1));
  justMade = true;
  try {
    view.dispatch(placed.scrollIntoView());
  } finally {
    justMade = false;
  }
  return true;
}

/** Turns the view at `pos` into the ordinary list of links it is in the file. */
export function turnIntoLinks(view: EditorView, pos: number): boolean {
  const node = view.state.doc.nodeAt(pos);
  const ctx = contexts.get(view);
  if (!ctx || node?.type.name !== "pages_view" || !view.editable) return false;
  const list = ctx.get(parserCtx)(plainList(String(node.attrs.source))).content;
  const tr = view.state.tr.replaceWith(pos, pos + node.nodeSize, list.size > 0 ? list : view.state.schema.nodes.paragraph!.create());
  view.dispatch(tr.setSelection(Selection.near(tr.doc.resolve(pos), 1)).scrollIntoView());
  return true;
}
