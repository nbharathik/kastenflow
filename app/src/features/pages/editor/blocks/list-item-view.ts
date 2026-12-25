// A row of a list: its bullet, number or to-do box, and the text beside it.
// Drawn with plain elements and nothing else, so a page of a thousand rows opens
// at once, and it never moves the caret: a new row must not pull back the
// letters typed right after it.
//
// The box of a to-do is a checkbox named after its words, for screen readers.

import "./list-item.css";

import { listItemSchema } from "@milkdown/kit/preset/commonmark";
import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView, NodeView, ViewMutationRecord } from "@milkdown/kit/prose/view";
import { $view } from "@milkdown/kit/utils";

import { el } from "../ui/dom";

type Kind = "bullet" | "ordered" | "checked" | "unchecked";

const kindOf = ({ attrs }: Node): Kind =>
  typeof attrs.checked === "boolean" ? (attrs.checked ? "checked" : "unchecked") : attrs.listType === "ordered" ? "ordered" : "bullet";

class ListItemView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly row: HTMLElement;
  private readonly mark: HTMLElement;
  private shown = "";

  constructor(
    private node: Node,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    this.dom = el("div", "milkdown-list-item-block");
    this.dom.setAttribute("role", "presentation");
    this.row = el("li", "list-item");
    const box = el("div", "label-wrapper", { contentEditable: "false" });
    this.mark = el("span", "label");
    box.append(this.mark);
    const children = el("div", "children");
    this.contentDOM = el("div", "content-dom");
    this.contentDOM.setAttribute("data-content-dom", "true");
    children.append(this.contentDOM);
    this.row.append(box, children);
    this.dom.append(this.row);
    // The caret stays where it is while the box is pressed.
    box.addEventListener("mousedown", (event) => event.preventDefault());
    this.mark.addEventListener("click", () => this.tick());
    // Shown again later, a hidden page must not play the tick once more.
    this.mark.addEventListener("animationend", () => this.dom.classList.remove("is-ticked-now"));
    this.render();
  }

  update(node: Node): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.render();
    return true;
  }

  selectNode(): void {
    this.dom.classList.add("selected");
    this.row.classList.add("ProseMirror-selectednode");
  }

  deselectNode(): void {
    this.dom.classList.remove("selected");
    this.row.classList.remove("ProseMirror-selectednode");
  }

  stopEvent(event: Event): boolean {
    return event.target === this.mark && event.type !== "dragstart";
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    if (mutation.type === "selection") return false;
    return !this.contentDOM.contains(mutation.target) || (mutation.target === this.contentDOM && mutation.type === "attributes");
  }

  private render(): void {
    const kind = kindOf(this.node);
    const label = kind === "ordered" ? String(this.node.attrs.label) : "";
    const task = kind === "checked" || kind === "unchecked";
    const key = `${kind}:${label}:${this.view.editable}`;
    if (this.shown !== key) {
      // Only a box that was open a moment ago draws its tick with a small motion, not one that is opened ticked.
      const ticked = kind === "checked" && this.shown.startsWith("unchecked");
      this.shown = key;
      this.mark.className = `label ${kind}${this.view.editable ? "" : " readonly"}`;
      this.mark.textContent = label;
      this.dom.classList.toggle("is-done", kind === "checked");
      this.dom.classList.toggle("is-ticked-now", ticked);
      if (task) {
        this.mark.setAttribute("role", "checkbox");
        this.mark.setAttribute("aria-checked", String(kind === "checked"));
        this.mark.tabIndex = -1;
      } else for (const name of ["role", "aria-checked", "aria-label", "tabindex"]) this.mark.removeAttribute(name);
      if (task && !this.view.editable) this.mark.setAttribute("aria-disabled", "true");
      else this.mark.removeAttribute("aria-disabled");
    }
    if (task) {
      const name = this.node.firstChild?.textContent.trim() || "Empty to-do";
      if (this.mark.getAttribute("aria-label") !== name) this.mark.setAttribute("aria-label", name);
    }
  }

  private tick(): void {
    const pos = this.getPos();
    const { checked } = this.node.attrs;
    if (pos === undefined || !this.view.editable || typeof checked !== "boolean") return;
    // With the editor focused, Ctrl+Z right after takes the tick back.
    if (!this.view.hasFocus()) this.view.focus();
    this.view.dispatch(this.view.state.tr.setNodeAttribute(pos, "checked", !checked));
  }
}

export const listItemView = $view(listItemSchema.node, () => (node, view, getPos) => new ListItemView(node, view, getPos));
