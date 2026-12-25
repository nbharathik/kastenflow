// A view in a page as the page draws it: the pages themselves, as a list, a
// table, a gallery or a board. The window draws them (`mountPagesView`), and is
// loaded for it only when a page has such a block. Without a window around it
// the links show as an ordinary list.

import "./pages-view.css";

import type { Ctx } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import { DOMSerializer } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView, NodeView } from "@milkdown/kit/prose/view";
import { $prose, $view } from "@milkdown/kit/utils";

import { linksOf, type PagesViewApi } from "../links";
import { freshHost } from "../blocks/embed-host";
import { el } from "../ui/dom";
import { pagesViewSchema } from "./node";
import { isJustMade, setPagesViewContext, VIEW_HOLDERS } from "./ops";

class PagesBlock implements NodeView {
  readonly dom: HTMLElement;
  private readonly heard = new Set<() => void>();
  private unmount: (() => void) | null = null;
  private gone = false;

  constructor(
    private node: Node,
    ctx: Ctx,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    this.dom = el("div", "kasten-pages-view", { contentEditable: "false" });
    const { mountPagesView } = linksOf(ctx);
    if (mountPagesView) this.unmount = mountPagesView(freshHost(this.dom), this.api(isJustMade()));
    else this.showLinks();
  }

  update(node: Node): boolean {
    if (node.type !== this.node.type) return false;
    if (node.attrs.source === this.node.attrs.source) return true;
    this.node = node;
    if (!this.unmount) this.showLinks();
    for (const listener of [...this.heard]) listener();
    return true;
  }

  destroy(): void {
    this.gone = true;
    this.heard.clear();
    // The page may be going away inside React's own update.
    if (this.unmount) queueMicrotask(this.unmount);
  }

  /** Clicks, keys and drags in the view are its own. */
  stopEvent(): boolean {
    return this.unmount !== null;
  }

  ignoreMutation(): boolean {
    return true;
  }

  private showLinks(): void {
    this.dom.replaceChildren(DOMSerializer.fromSchema(this.node.type.schema).serializeNode(this.node));
    for (const link of this.dom.querySelectorAll("[data-wiki-link]")) link.className = "kasten-embed-link";
  }

  private api(fresh: boolean): PagesViewApi {
    return {
      fresh,
      source: () => String(this.node.attrs.source),
      subscribe: (listener) => {
        this.heard.add(listener);
        return () => void this.heard.delete(listener);
      },
      editable: () => !this.gone && this.view.editable,
      open: () => !this.gone,
      change: (edit) => {
        const pos = this.gone ? undefined : this.getPos();
        if (pos === undefined || !this.view.editable) return false;
        const source = String(this.node.attrs.source);
        const next = edit(source);
        // An ordinary step of the page's undo.
        if (next !== source) this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, source: next }));
        return true;
      },
    };
  }
}

export const pagesViewView = $view(pagesViewSchema.node, (ctx) => (node, view, getPos) => new PagesBlock(node, ctx, view, getPos));

/** Whether a view stands where its Markdown would read back as comments and a list. */
export function hasMisplacedView(doc: Node): boolean {
  let misplaced = false;
  const visit = (parent: Node, fits: boolean) =>
    parent.forEach((child) => {
      if (child.type.name === "pages_view") misplaced ||= !fits;
      else if (!child.isTextblock && !child.isLeaf) visit(child, fits && (VIEW_HOLDERS.has(child.type.name) || child.type.name === "columns"));
    });
  visit(doc, true);
  return misplaced;
}

/** Whether a slice of a step brings a view. */
const bringsView = (step: unknown): boolean => {
  let found = false;
  (step as { slice?: { content: Node["content"] } }).slice?.content.descendants((node) => {
    found ||= node.type.name === "pages_view";
    return !found;
  });
  return found;
};

export const pagesViewKeys = $prose(
  (ctx) =>
    new Plugin({
      key: new PluginKey("KASTEN_PAGES_VIEW"),
      view: (view) => {
        setPagesViewContext(view, ctx);
        return {};
      },
      // One dragged or pasted into a list or a quote is refused.
      filterTransaction: (tr) => !tr.docChanged || !tr.steps.some(bringsView) || !hasMisplacedView(tr.doc),
      props: {
        /** Enter goes into the picked view, to its rows. */
        handleKeyDown(view, event) {
          const { selection } = view.state;
          if (event.key !== "Enter" || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
          if (!(selection instanceof NodeSelection) || selection.node.type.name !== "pages_view") return false;
          const inside = (view.nodeDOM(selection.from) as HTMLElement | null)?.querySelector<HTMLElement>('[tabindex="0"], button, input');
          inside?.focus();
          return inside !== null && inside !== undefined;
        },
        /** Letters typed on a picked view go in a line below: they never take its place. */
        handleTextInput(view, _from, _to, text) {
          const { selection, schema, tr } = view.state;
          if (!(selection instanceof NodeSelection) || selection.node.type.name !== "pages_view") return false;
          tr.insert(selection.to, schema.nodes.paragraph!.create(null, schema.text(text)));
          view.dispatch(tr.setSelection(TextSelection.create(tr.doc, selection.to + 1 + text.length)).scrollIntoView());
          return true;
        },
      },
    }),
);
