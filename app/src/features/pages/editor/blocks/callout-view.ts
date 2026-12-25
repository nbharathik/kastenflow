// The callout as Notion shows it: an icon that picks the kind, an optional
// title, and the editable body. One written with `+` or `-` after its kind folds,
// as in Obsidian: `-` starts folded.

import { TextSelection } from "@milkdown/kit/prose/state";
import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView, NodeView, ViewMutationRecord } from "@milkdown/kit/prose/view";
import { $view } from "@milkdown/kit/utils";

import { el } from "../ui/dom";
import { Popover } from "../ui/popover";
import { calloutKind, calloutSchema, PICKER_KINDS } from "./callout";
import { Fold } from "./folds";
import { titleIn } from "./titles";
import { foldButton, showFold, titleWords } from "./toggle-view";

class CalloutView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  private readonly icon: HTMLButtonElement;
  private readonly arrow: HTMLButtonElement;
  /** Names a callout that folds and has no title, as there must be something to show of it. */
  private readonly label: HTMLElement;
  private readonly fold: Fold;
  private menu: Popover | null = null;

  constructor(
    private node: Node,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
  ) {
    this.dom = el("div", "kasten-callout");
    this.icon = el("button", "kasten-callout-icon", { type: "button", contentEditable: "false" });
    this.icon.addEventListener("mousedown", (event) => event.preventDefault());
    this.icon.addEventListener("click", () => this.pickKind());
    this.label = el("span", "kasten-callout-label", { contentEditable: "false" });
    this.contentDOM = el("div", "kasten-callout-body");
    const main = el("div", "kasten-callout-main");
    main.append(this.label, this.contentDOM);
    this.arrow = foldButton("kasten-callout-arrow", (beside) => (beside ? this.fold.flipBeside() : this.fold.flip()));
    this.dom.append(this.icon, main, this.arrow);
    this.fold = Fold.of(node, view, getPos, node.attrs.fold !== "-", () => this.render(), { block: this.dom, body: this.contentDOM });
    this.render();
  }

  update(node: Node): boolean {
    if (node.type !== this.node.type || !this.fold.update(node)) return false;
    this.node = node;
    this.render();
    return true;
  }

  stopEvent(event: Event): boolean {
    const target = event.target as globalThis.Node | null;
    return this.icon.contains(target) || this.arrow.contains(target);
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    if (mutation.type === "selection") return false;
    return !this.contentDOM.contains(mutation.target);
  }

  destroy(): void {
    this.fold.destroy();
    this.menu?.close();
  }

  private render(): void {
    const { kind, fold } = this.node.attrs as { kind: string; fold: string };
    const style = calloutKind(kind);
    const title = titleIn(this.node);
    this.dom.dataset.callout = kind.toLowerCase();
    this.dom.dataset.tone = style.tone;
    this.dom.classList.toggle("can-fold", fold !== "");
    this.dom.classList.toggle("is-folded", fold !== "" && !this.fold.isOpen);
    this.dom.classList.toggle("is-untitled", title !== null && title.content.size === 0);
    this.icon.textContent = style.icon;
    this.icon.setAttribute("aria-label", `${style.label} callout. Change type`);
    this.label.textContent = style.label;
    this.label.hidden = fold === "" || title !== null;
    this.dom.style.setProperty("--callout-label", JSON.stringify(style.label));
    showFold(this.arrow, this.fold.isOpen, titleWords(this.node) || "this callout");
  }

  private setAttrs(attrs: Record<string, string>): void {
    const pos = this.getPos();
    if (pos === undefined) return;
    this.view.dispatch(this.view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, ...attrs }));
  }

  private pickKind(): void {
    const current = String(this.node.attrs.kind).toLowerCase();
    const items = PICKER_KINDS.map((kind) => ({
      key: kind,
      label: calloutKind(kind).label,
      icon: calloutKind(kind).icon,
      active: kind === current,
      onPick: () => this.setAttrs({ kind }),
    }));
    const titled = titleIn(this.node) !== null;
    const folds = this.node.attrs.fold !== "";
    const more = [
      { key: "title", label: titled ? "Remove title" : "Add a title", icon: "T", onPick: () => (titled ? this.removeTitle() : this.addTitle()) },
      { key: "fold", label: folds ? "Always show it all" : "Let it fold", icon: "icon:toggle", onPick: () => this.setFold(!folds) },
    ];
    this.menu?.close();
    this.menu = new Popover([{ title: "Callout type", items }, { items: more }], {
      anchor: () => this.icon.getBoundingClientRect(),
      ownKeys: true,
      label: "Callout type",
    });
  }

  private setFold(on: boolean): void {
    this.fold.set(true);
    this.setAttrs({ fold: on ? "+" : "" });
  }

  private addTitle(): void {
    const pos = this.getPos();
    const type = this.view.state.schema.nodes.callout_title;
    if (pos === undefined || !type) return;
    const tr = this.view.state.tr.insert(pos + 1, type.create());
    this.view.dispatch(tr.setSelection(TextSelection.create(tr.doc, pos + 2)));
    this.view.focus();
  }

  private removeTitle(): void {
    const pos = this.getPos();
    const title = titleIn(this.node);
    if (pos !== undefined && title) this.view.dispatch(this.view.state.tr.delete(pos + 1, pos + 1 + title.nodeSize));
  }
}

export const calloutView = $view(calloutSchema.node, () => (node, view, getPos) => new CalloutView(node, view, getPos));
