// What is not on the page, drawn as the page would draw it: words and blocks
// of the other version. Still pictures only: no embed starts, no link goes
// anywhere, nothing in them can be written in.

import { DOMSerializer, type DOMOutputSpec, type Fragment, type Mark, type Node, type Schema } from "@milkdown/kit/prose/model";

import { calloutKind } from "../pages/editor/blocks/callout";
import { drawTex } from "../pages/editor/blocks/katex-draw";
import { titleIn } from "../pages/editor/blocks/titles";
import { asPercent } from "../pages/editor/columns/drag";
import { parseRatio } from "../pages/editor/columns/serialize";
import { parseWikiTarget } from "../pages/editor/links";
import { el } from "../pages/editor/ui/dom";
import { wordDiff } from "./words";

/** Draws words or blocks. */
export type StillDrawing = (content: Fragment) => DocumentFragment;

const inside = (dom: HTMLElement, contentDOM: HTMLElement): DOMOutputSpec => ({ dom, contentDOM });

function listItem(node: Node): DOMOutputSpec {
  const { checked, listType, label } = node.attrs as { checked?: boolean | null; listType?: string; label?: string };
  const kind = typeof checked === "boolean" ? (checked ? "checked" : "unchecked") : listType === "ordered" ? "ordered" : "bullet";
  const dom = el("div", `milkdown-list-item-block${kind === "checked" ? " is-done" : ""}`);
  const row = el("div", "list-item");
  const box = el("div", "label-wrapper");
  box.append(el("span", `label ${kind} readonly`, { textContent: kind === "ordered" ? String(label ?? "") : "" }));
  const children = el("div", "children");
  const content = el("div", "content-dom");
  children.append(content);
  row.append(box, children);
  dom.append(row);
  return inside(dom, content);
}

function callout(node: Node): DOMOutputSpec {
  const kind = String(node.attrs.kind);
  const { icon, tone } = calloutKind(kind);
  const dom = el("div", "kasten-callout");
  dom.dataset.callout = kind.toLowerCase();
  dom.dataset.tone = tone;
  const main = el("div", "kasten-callout-main");
  const body = el("div", "kasten-callout-body");
  main.append(body);
  dom.append(el("span", "kasten-callout-icon", { textContent: icon }), main);
  return inside(dom, body);
}

function toggle(node: Node): DOMOutputSpec {
  // Open, or what is in it would be left out without a word.
  const dom = el("div", `kasten-toggle is-open${titleIn(node)?.content.size ? "" : " is-untitled"}`);
  const arrow = el("span", "kasten-toggle-arrow");
  arrow.setAttribute("aria-expanded", "true");
  arrow.setAttribute("aria-hidden", "true");
  const main = el("div", "kasten-toggle-main");
  dom.append(arrow, main);
  return inside(dom, main);
}

function columns(node: Node): DOMOutputSpec {
  const dom = el("div", "kasten-columns");
  const body = el("div", "kasten-columns-body");
  const parts = asPercent(parseRatio(String(node.attrs.ratio), node.childCount));
  body.style.setProperty("--kf-columns", parts.map((p) => `minmax(0, ${p}fr)`).join(" "));
  dom.append(body);
  return inside(dom, body);
}

function table(): DOMOutputSpec {
  return ["div", { class: "milkdown-table-block" }, ["div", { class: "table-wrapper" }, ["table", { class: "children" }, ["tbody", 0]]]];
}

function math(tag: "span" | "div", className: string, tex: string): HTMLElement {
  const host = el(tag, className);
  drawTex(host, tex, tag === "div");
  return host;
}

function link(node: Node): HTMLElement {
  const { title, heading, alias } = parseWikiTarget(String(node.attrs.value));
  const name = title.split("/").at(-1)!.replace(/\.(md|canvas|deck|drawio|yaml)$/i, "");
  const dom = el("span", "kasten-mention");
  dom.append(el("span", "kasten-mention-title", { textContent: alias || (name && heading ? `${name} › ${heading}` : name || heading) }));
  return dom;
}

/** `url` is where the window loads a picture of the page from. */
export function stillDrawing(schema: Schema, url: (src: string) => string): StillDrawing {
  const picture = (node: Node, className: string) => el("img", className, { src: url(String(node.attrs.src ?? "")), alt: String(node.attrs.alt ?? ""), draggable: false });
  const nodes: Record<string, (node: Node) => DOMOutputSpec> = {
    ...DOMSerializer.nodesFromSchema(schema),
    list_item: listItem,
    callout,
    callout_title: () => ["p", { class: "kasten-callout-title" }, 0],
    toggle,
    toggle_title: () => ["div", { class: "kasten-toggle-title" }, 0],
    columns,
    table,
    code_block: () => ["div", { class: "milkdown-code-block" }, ["pre", ["code", 0]]],
    math_block: (node) => math("div", "kasten-math-block", node.textContent),
    math_inline: (node) => math("span", "kasten-math", String(node.attrs.value)),
    wiki_link: link,
    image: (node) => picture(node, "changes-picture"),
    "image-block": (node) => {
      const dom = el("div", "milkdown-image-block changes-picture-block");
      dom.append(picture(node, "changes-picture"));
      if (node.attrs.caption) dom.append(el("div", "changes-caption", { textContent: String(node.attrs.caption) }));
      return dom;
    },
  };
  const marks = { ...DOMSerializer.marksFromSchema(schema), link: (_mark: Mark, _inline: boolean): DOMOutputSpec => ["a", 0] };
  const serializer = new DOMSerializer(nodes, marks);
  return (content) => {
    const out = serializer.serializeFragment(content) as DocumentFragment;
    // A heading's name is that of the one on the page.
    for (const named of out.querySelectorAll("[id]")) named.removeAttribute("id");
    return out;
  };
}

/** A piece of code with its changed words, in place of the editor's own, which cannot show words that are not in it. */
export function codeChanges(before: string, after: string): HTMLElement {
  const dom = el("div", "milkdown-code-block changes-code");
  const pre = el("pre", "");
  const code = el("code", "");
  for (const { kind, text } of wordDiff(before, after)) {
    if (kind === "same") code.append(text);
    else code.append(el(kind === "added" ? "ins" : "del", `change-words is-${kind}`, { textContent: text }));
  }
  pre.append(code);
  dom.append(pre);
  return dom;
}
