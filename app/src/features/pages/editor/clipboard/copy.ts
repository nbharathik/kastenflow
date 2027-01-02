// What a copy gives to other apps. As HTML: lists without extra paragraphs, a
// box for each to-do, formulas with their TeX, links as the words they show.
// As text: the Markdown that the page would write to its file.

import { schemaCtx, serializerCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { DOMSerializer, Fragment, Slice, type DOMOutputSpec, type Node, type Schema } from "@milkdown/kit/prose/model";

import { withoutBlankLines } from "../content";
import { isFileTarget, parseWikiTarget } from "../links";
import { viewInHeading } from "../project-view";
import { cellText } from "../tables/grid";
import { COMMENT } from "../talk/model";
import { withoutTaskSpace } from "../task-space";

/** What a link says to someone who has no brackets to click: its own words, the page, the file without its folder, or the live view. */
function linkWords(value: string): string {
  const { title, heading, alias } = parseWikiTarget(value);
  return alias || (isFileTarget(title) ? title.slice(title.lastIndexOf("/") + 1) : title) || viewInHeading(heading) || heading || value;
}

function forOthers(root: DocumentFragment | HTMLElement, doc: Document): void {
  for (const li of root.querySelectorAll("li")) {
    const line = li.firstElementChild;
    if (line?.localName === "p" && li.dataset.spread !== "true") line.replaceWith(...line.childNodes);
    if (li.dataset.itemType !== "task") continue;
    const box = doc.createElement("input");
    box.setAttribute("type", "checkbox");
    box.setAttribute("disabled", "");
    if (li.dataset.checked === "true") box.setAttribute("checked", "");
    li.prepend(box, " ");
  }
  for (const math of root.querySelectorAll<HTMLElement>("[data-math]")) {
    const marks = "$".repeat(Number(math.dataset.dollars) || 1);
    math.textContent = marks + math.dataset.math! + marks;
  }
  // The page reads a link back from its attributes, so the words are free for others.
  for (const link of root.querySelectorAll<HTMLElement>("[data-wiki-link]")) link.textContent = linkWords(link.dataset.wikiLink!);
  // A talk's comments come back when pasted here, and are no words anywhere else.
  for (const html of root.querySelectorAll<HTMLElement>('span[data-type="html"]')) if (COMMENT.test(html.dataset.value?.trim() ?? "")) html.textContent = "";
  for (const heading of root.querySelectorAll("h1, h2, h3, h4, h5, h6")) heading.removeAttribute("id");
}

class CopySerializer extends DOMSerializer {
  override serializeFragment(fragment: Fragment, options: { document?: Document } = {}, target?: HTMLElement | DocumentFragment) {
    const out = super.serializeFragment(fragment, options, target);
    // Called for the whole copy first; the calls for what is in it have a target.
    if (!target) forOthers(out as DocumentFragment, options.document ?? document);
    return out;
  }
}

/** A cell that says how it is aligned only when the table does. */
const cell =
  (tag: "td" | "th") =>
  (node: Node): DOMOutputSpec => [tag, node.attrs.alignment ? { style: `text-align: ${String(node.attrs.alignment)}` } : {}, 0];

export function copySerializer(schema: Schema): DOMSerializer {
  const nodes = { ...DOMSerializer.nodesFromSchema(schema), table_cell: cell("td"), table_header: cell("th") };
  return new CopySerializer(nodes, DOMSerializer.marksFromSchema(schema));
}

/** Picked items of a list go in a list of their kind: alone, a numbered item would come back as a dot and its Markdown as bare lines. */
export function inTheirList(slice: Slice, list: Node): Slice {
  if (slice.content.firstChild?.type.name !== "list_item" || !/_list$/.test(list.type.name) || slice.openStart > 0 || slice.openEnd > 0) return slice;
  return new Slice(Fragment.from(list.type.create(list.attrs, slice.content)), 0, 0);
}

/** Cells picked in a table, as a spreadsheet takes them: tabs between them, a line for each row. */
const cellsAsText = (rows: Fragment): string => rows.content.map((row) => row.content.content.map(cellText).join("\t")).join("\n");

/** The Markdown of what was copied; words from one line, or code, are only themselves. */
export function copiedText(ctx: Ctx, slice: Slice): string {
  const { content } = slice;
  if (/^table_(header_)?row$/.test(content.firstChild?.type.name ?? "")) return cellsAsText(content);
  let only = content;
  while (only.childCount === 1 && !only.firstChild!.isInline) only = only.firstChild!.content;
  const plain = only.childCount <= 1 && (!only.firstChild || (only.firstChild.isText && slice.openStart > 0 && slice.openEnd > 0));
  if (plain) return only.textBetween(0, only.size, "\n");
  const doc = ctx.get(schemaCtx).topNodeType.createAndFill(null, content);
  if (!doc) return content.textBetween(0, content.size, "\n");
  const blocks = doc.content.content.map((node) => withoutBlankLines(withoutTaskSpace(node)));
  return ctx.get(serializerCtx)(doc.type.create(null, blocks)).trimEnd();
}
