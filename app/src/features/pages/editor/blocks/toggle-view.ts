// The toggle as Notion shows it: a triangle, the title, and a body that folds
// away. Title and body are both the page's own text; the title is the first line.

import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView, NodeView, ViewMutationRecord } from "@milkdown/kit/prose/view";
import { $view } from "@milkdown/kit/utils";

import { parseWikiTarget } from "../links";
import { el } from "../ui/dom";
import { Fold } from "./folds";
import { isBlankBody, titleIn } from "./titles";
import { toggleSchema } from "./toggle";

/** The button that folds a toggle or a callout, in step with `fold`. */
export function foldButton(className: string, flip: (beside: boolean) => void): HTMLButtonElement {
  const button = el("button", className, { type: "button", contentEditable: "false" });
  // The caret stays where it is.
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.title = "Alt-click folds or unfolds all beside it";
  button.addEventListener("click", (event) => flip(event.altKey));
  return button;
}

/** `words` is what the button folds: its title (`titleWords`), or "this toggle". */
export function showFold(button: HTMLButtonElement, open: boolean, words: string): void {
  button.setAttribute("aria-expanded", String(open));
  button.setAttribute("aria-label", `${open ? "Collapse" : "Expand"} ${words}`);
}

/** The start of a toggle's or callout's title as plain words, a page link by its title; "" when it has none. */
export function titleWords(node: Node): string {
  const title = titleIn(node);
  const words = title?.textBetween(0, title.content.size, " ", (leaf) => (leaf.type.name === "wiki_link" ? (parseWikiTarget(String(leaf.attrs.value)).alias || parseWikiTarget(String(leaf.attrs.value)).title) : " "));
  const line = (words ?? "").replace(/\s+/g, " ").trim();
  return line.length > 80 ? `${line.slice(0, 80).trimEnd()}…` : line;
}

class ToggleView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly arrow: HTMLButtonElement;
  private readonly fold: Fold;

  constructor(
    private node: Node,
    view: EditorView,
    getPos: () => number | undefined,
  ) {
    this.dom = el("div", "kasten-toggle");
    this.arrow = foldButton("kasten-toggle-arrow", (beside) => (beside ? this.fold.flipBeside() : this.fold.flip()));
    this.contentDOM = el("div", "kasten-toggle-main");
    this.dom.append(this.arrow, this.contentDOM);
    // A toggle opens as the file says; one with nothing inside yet opens for typing.
    this.fold = Fold.of(node, view, getPos, Boolean(node.attrs.open) || isBlankBody(node), () => this.render(), { block: this.dom, body: this.contentDOM });
    this.render();
  }

  update(node: Node): boolean {
    if (node.type !== this.node.type || !this.fold.update(node)) return false;
    this.node = node;
    this.render();
    return true;
  }

  destroy(): void {
    this.fold.destroy();
  }

  stopEvent(event: Event): boolean {
    return this.arrow.contains(event.target as globalThis.Node | null);
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    if (mutation.type === "selection") return false;
    return !this.contentDOM.contains(mutation.target);
  }

  private render(): void {
    this.dom.classList.toggle("is-open", this.fold.isOpen);
    this.dom.classList.toggle("is-untitled", !titleIn(this.node)?.content.size);
    showFold(this.arrow, this.fold.isOpen, titleWords(this.node) || "this toggle");
  }
}

export const toggleView = $view(toggleSchema.node, () => (node, view, getPos) => new ToggleView(node, view, getPos));
