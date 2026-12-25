// A view in a page as the editor holds it: one block that is moved, copied and
// deleted whole, with its exact text. What is drawn is worked out from the text,
// and every change of the view is a change of the text, so saving writes it as
// it is and the page's own undo takes a change back.

import type { DOMOutputSpec, Node } from "@milkdown/kit/prose/model";
import { $nodeSchema } from "@milkdown/kit/utils";

import { readForm } from "../../../pages-view/form";

/** Where the page is only shown (another page's embed, a copy for another app): its name, and a list of links. */
function plain(node: Node): DOMOutputSpec {
  const source = String(node.attrs.source);
  const form = readForm(source);
  const name = typeof form?.settings.name === "string" ? form.settings.name.trim() : "";
  const items = (form?.items ?? []).map((item): DOMOutputSpec => ["li", ["span", { "data-wiki-link": item.inner }, item.label || item.target]]);
  return ["div", { "data-pages-view": source }, ...(name ? [["p", ["strong", name]] satisfies DOMOutputSpec] : []), ...(items.length > 0 ? [["ul", ...items] as DOMOutputSpec] : [])];
}

export const pagesViewSchema = $nodeSchema("pages_view", () => ({
  group: "block",
  atom: true,
  isolating: true,
  selectable: true,
  attrs: { source: { default: "" } },
  parseDOM: [
    {
      tag: "div[data-pages-view]",
      // A pasted text that is no view is not made one.
      getAttrs: (dom) => {
        const source = (dom as HTMLElement).dataset.pagesView ?? "";
        return readForm(source) ? { source } : false;
      },
    },
  ],
  toDOM: plain,
  parseMarkdown: {
    match: (node) => node.type === "pagesView",
    runner: (state, node, type) => {
      state.addNode(type, { source: String(node.source ?? "") });
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === "pages_view",
    runner: (state, node) => {
      state.addNode("html", undefined, String(node.attrs.source));
    },
  },
}));
