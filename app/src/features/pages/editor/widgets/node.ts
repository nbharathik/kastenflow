// A widget in the page: a fenced block with the word `widget` (docs/widgets.md),
// read as one node that holds the block's lines. The app draws it
// (LinkProvider.mountWidget); its Markdown stays the lines, so a widget nobody
// changed is written back byte for byte, and one that is copied is its text.

import { $nodeSchema, $remark } from "@milkdown/kit/utils";

import { plain } from "../../../widgets/model/plain";
import { eachParent, type MdNode } from "../blocks/mdast";

/** The word after the fence. */
const LANG = "widget";

/** Whether a fenced block's first word names a widget. */
export const isWidgetFence = (lang: unknown): boolean => typeof lang === "string" && lang.toLowerCase() === LANG;

/** The fence as a node of its own, before the editor takes it for code. */
export const remarkWidget = $remark("kastenWidget", () => () => (tree) => {
  eachParent(tree as unknown as MdNode, (parent) => {
    for (const child of parent.children) if (child.type === "code" && isWidgetFence(child.lang)) child.type = "widget";
  });
});

/** What the widget says, for where it cannot be drawn. Never throws: a page is always shown and copied. */
function words(value: string): string {
  try {
    return plain(value) || value;
  } catch {
    return value;
  }
}

export const widgetSchema = $nodeSchema("widget", () => ({
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  defining: true,
  isolating: true,
  attrs: { value: { default: "" }, lang: { default: LANG }, meta: { default: "" } },
  parseDOM: [
    {
      tag: "div[data-widget]",
      getAttrs: (dom) => {
        const { widget, meta } = (dom as HTMLElement).dataset;
        // One line break style inside the editor; a tag of another page's own that is called the same holds no lines.
        return widget?.trim() ? { value: widget.replace(/\r\n?/g, "\n"), lang: LANG, meta: meta ?? "" } : false;
      },
    },
  ],
  toDOM: (node) => ["div", { "data-widget": String(node.attrs.value), "data-meta": String(node.attrs.meta), class: "kasten-widget-still" }, ["pre", words(String(node.attrs.value))]],
  parseMarkdown: {
    match: (node) => node.type === "widget",
    runner: (state, node, type) => {
      state.addNode(type, { value: String(node.value ?? ""), lang: String(node.lang ?? LANG), meta: String(node.meta ?? "") });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "widget",
    runner: (state, node) => {
      state.addNode("code", undefined, String(node.attrs.value), { lang: String(node.attrs.lang) || LANG, meta: String(node.attrs.meta) || null });
    },
  },
}));
