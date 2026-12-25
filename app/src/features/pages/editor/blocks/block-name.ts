// The name of a block, as Obsidian writes it, so that a link can go to it
// (`[[Page#^name]]`): `^name` after a space at the end of a paragraph, a list
// item or a heading, or alone on a line under a table, code, a quote or a
// whole list. It is no word of the page: it is kept as the file has it and not
// shown. What a name does while its block is edited is in block-name-keep.ts.

import "./block-name.css";

import type { Node } from "@milkdown/kit/prose/model";
import { $nodeSchema, $remark } from "@milkdown/kit/utils";

import { eachParent, type MdNode, type MdParent } from "./mdast";
import { TITLE_GUARD } from "./titles";

/** A name at the end of a text: the space before it, and the name. */
const AT_END = /(^|[ \t]+)\^([A-Za-z0-9-]+)[ \t]*$/;

/** What a block can be named by: letters, digits and hyphens. */
const fits = (name: string) => /^[A-Za-z0-9-]+$/.test(name);

/** Whether the file has a name there, and not a `\^` that is only a sign. */
function written(node: MdNode, src: string, name: string): boolean {
  const [start, end] = [node.position?.start.offset, node.position?.end.offset];
  if (start === undefined || end === undefined) return false;
  const own = src.slice(start, end).replace(/[ \t]+#+[ \t]*$/, "").trimEnd();
  return new RegExp(`(^|[^\\\\])\\^${name}$`).test(own.replace(/\r?\n[ \t]*[-=]+$/, ""));
}

function readName(node: MdParent, src: string): void {
  const last = node.children[node.children.length - 1];
  if (last?.type !== "text") return;
  const text = last.value ?? "";
  const found = AT_END.exec(text);
  if (!found) return;
  const name = found[2]!;
  const kids = node.children.slice(0, -1);
  const words = text.slice(0, found.index);
  let before = found[1]!;
  if (words === "" && before === "" && kids.length > 0) {
    // On a line of its own under the words of the block, else against something that is no text: `**a**^b` is no name.
    if (kids[kids.length - 1]!.type !== "break") return;
    kids.pop();
    before = "\n";
  }
  if (!written(node, src, name)) return;
  if (words !== "") kids.push({ ...last, value: words });
  node.children = [...kids, { type: "blockName", name, before }];
}

const handler = (node: MdNode, parent: MdNode | undefined): string => {
  const at = parent?.children?.indexOf(node) ?? 0;
  const above = parent?.children?.[at - 1];
  const before = !above || above.type === "break" ? "" : String(node.before || " ");
  return `${before}^${String(node.name)}`;
};
handler.peek = (node: MdNode) => (node.before === "\n" ? "\n" : " ");
const lineHandler = (node: MdNode): string => `^${String(node.name)}`;

export const remarkBlockName = $remark("kastenBlockName", () => function (this: { data(): object }) {
  const data = this.data() as { toMarkdownExtensions?: unknown[] };
  (data.toMarkdownExtensions ??= []).push({ handlers: { blockName: handler, blockNameLine: lineHandler } });
  return (tree: unknown, file: unknown) => {
    const src = String(file);
    // The title of a toggle or a callout is read here too, and has no name.
    if (!src.includes("^") || src.startsWith(TITLE_GUARD)) return;
    eachParent(tree as MdNode, (parent) => {
      if (parent.type === "paragraph" || parent.type === "heading") return readName(parent, src);
      parent.children = parent.children.map((child, index) => {
        if (child.type !== "paragraph" || (parent.type === "listItem" && index === 0)) return child;
        readName(child as MdParent, src);
        const only = child.children?.length === 1 ? child.children[0]! : null;
        return only?.type === "blockName" ? { type: "blockNameLine", name: only.name, position: child.position } : child;
      });
    });
  };
});

const pasted = (dom: HTMLElement | string) => {
  const name = typeof dom === "string" ? "" : (dom.dataset.blockName ?? "");
  return fits(name) ? name : null;
};

export const blockNameSchema = $nodeSchema("block_name", () => ({
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,
  draggable: false,
  // No defaults: the editor never makes one by itself to fill a block. `before` is how the file sets it off.
  attrs: { name: {}, before: {} },
  parseDOM: [{ tag: "span[data-block-name]", getAttrs: (dom) => { const name = pasted(dom); return name === null ? false : { name, before: " " }; } }],
  toDOM: (node) => ["span", { "data-block-name": node.attrs.name, class: "kasten-block-name", "aria-hidden": "true" }],
  parseMarkdown: {
    match: (node) => node.type === "blockName",
    runner: (state, node, type) => void state.addNode(type, { name: node.name as string, before: node.before as string }),
  },
  toMarkdown: {
    match: (node) => node.type.name === "block_name",
    runner: (state, node) => void state.addNode("blockName", undefined, undefined, { name: node.attrs.name, before: node.attrs.before }),
  },
}));

export const blockNameLineSchema = $nodeSchema("block_name_line", () => ({
  group: "block",
  atom: true,
  selectable: false,
  draggable: false,
  attrs: { name: {} },
  parseDOM: [{ tag: "div[data-block-name]", getAttrs: (dom) => { const name = pasted(dom); return name === null ? false : { name }; } }],
  toDOM: (node) => ["div", { "data-block-name": node.attrs.name, class: "kasten-block-name-line", "aria-hidden": "true" }],
  parseMarkdown: {
    match: (node) => node.type === "blockNameLine",
    runner: (state, node, type) => void state.addNode(type, { name: node.name as string }),
  },
  toMarkdown: {
    match: (node) => node.type.name === "block_name_line",
    runner: (state, node) => void state.addNode("blockNameLine", undefined, undefined, { name: node.attrs.name }),
  },
}));

export const isNameLine = (node: Node | null | undefined): boolean => node?.type.name === "block_name_line";
export const isName = (node: Node | null | undefined): boolean => node?.type.name === "block_name";

/** Whether a paragraph holds no words, only the name of the ones that were there. */
export const holdsOnlyName = (node: Node): boolean => node.type.name === "paragraph" && node.childCount === 1 && isName(node.firstChild);

/** The name typed at the end of a line, which is only read as one when the page opens again. */
export const typedName = (text: string): string | null => AT_END.exec(text)?.[2] ?? null;
