// A table in a page, with the kit's own handles for its rows and columns.
//
// The kit draws a small program with nine buttons for every table, though its
// handles show only under the pointer: more than a tenth of the time a long
// page took to open. So a table is drawn as a table, and the kit's part comes
// around it when the pointer first comes over it (or presses in it).

import { TableNodeView } from "@milkdown/kit/component/table-block";
import type { Ctx } from "@milkdown/kit/ctx";
import { tableSchema } from "@milkdown/kit/preset/gfm";
import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView, NodeView, ViewMutationRecord } from "@milkdown/kit/prose/view";
import { $view } from "@milkdown/kit/utils";

import { el } from "../ui/dom";

class TableView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  /** The kit's view, around the rows of this one, once it was needed. */
  private kit: TableNodeView | null = null;

  constructor(
    private readonly ctx: Ctx,
    private node: Node,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    // The same boxes as the kit's, so that nothing moves when its handles come.
    this.dom = el("div", "milkdown-table-block");
    this.contentDOM = el("tbody", "content-dom");
    this.contentDOM.setAttribute("data-content-dom", "true");
    const table = el("table", "children");
    const wrapper = el("div", "table-wrapper");
    const box = el("div", "");
    table.append(this.contentDOM);
    wrapper.append(table);
    box.append(wrapper);
    this.dom.append(box);
    this.dom.addEventListener("pointerenter", this.wake);
  }

  update(node: Node): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    if (this.kit) {
      this.kit.node = node;
      this.kit.nodeRef.value = node;
    }
    return true;
  }

  stopEvent(event: Event): boolean {
    if (event.type === "mousedown" || event.type === "pointerdown") this.wake();
    return this.kit ? this.kit.stopEvent(event) : event.type === "drop" || event.type.startsWith("drag");
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    if (mutation.type === "selection") return false;
    return !this.contentDOM.contains(mutation.target) || (mutation.target === this.contentDOM && mutation.type === "attributes");
  }

  destroy(): void {
    this.kit?.destroy();
    this.kit = null;
  }

  /** Puts the kit's handles around the rows. Nothing is seen of it, and the caret in the table stays where it is. */
  private readonly wake = (): void => {
    // Not in the middle of a word being composed: it would end there. The next press or pointer tries again.
    if (this.kit || this.view.composing || !this.view.editable) return;
    this.dom.removeEventListener("pointerenter", this.wake);
    const kit = new TableNodeView(this.ctx, this.node, this.view, this.getPos);
    const scrolled = this.contentDOM.closest(".table-wrapper")?.scrollLeft ?? 0;
    const selection = document.getSelection();
    const { anchorNode, anchorOffset, focusNode, focusOffset } = selection ?? {};
    const inside = Boolean(anchorNode && focusNode && (this.contentDOM.contains(anchorNode) || this.contentDOM.contains(focusNode)));
    kit.contentDOM.replaceWith(this.contentDOM);
    kit.contentDOM = this.contentDOM;
    this.dom.replaceChildren(...kit.dom.childNodes);
    // Rows that move in the page take the caret out of them, and a wide table back to its start.
    if (inside) selection!.setBaseAndExtent(anchorNode!, anchorOffset!, focusNode!, focusOffset!);
    if (scrolled) this.contentDOM.closest(".table-wrapper")!.scrollLeft = scrolled;
    this.kit = kit;
  };
}

export const tableView = $view(tableSchema.node, (ctx) => (node, view, getPos) => new TableView(ctx, node, view, getPos));
