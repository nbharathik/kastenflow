// A widget as the page shows it. The window draws it (LinkProvider.mountWidget)
// into an element of its own; here is only what the editor has to know: which
// events are the widget's, that a click beside its controls opens its settings,
// and how a change comes back into the page.

import "./widget.css";

import { serializerCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView, NodeView } from "@milkdown/kit/prose/view";
import { $prose, $view } from "@milkdown/kit/utils";

import { freshHost } from "../blocks/embed-host";
import { linksOf, type MountedWidget, type WidgetOpen, type WidgetSpec } from "../links";
import { deleteBlock } from "../menus/block-ops";
import { el } from "../ui/dom";
import { writeWidget } from "./change";
import { widgetSchema } from "./node";
import { takeOpen } from "./insert";

/** What a press on belongs to the widget and never picks it. */
const CONTROLS = "button, a, input, select, textarea, label, summary, canvas, [role], [tabindex], [contenteditable='true']";

/** The views of each editor's widgets, for the keys and for what follows the page's own text. */
const drawn = new WeakMap<EditorView, Set<WidgetView>>();

/** The page as Markdown, worked out once for each state of it. */
const bodies = new WeakMap<Node, string>();
function bodyOf(ctx: Ctx, doc: Node): string {
  let body = bodies.get(doc);
  if (body === undefined) {
    body = ctx.get(serializerCtx)(doc);
    bodies.set(doc, body);
  }
  return body;
}

/** Whether the widget shows something of the page's own text: its to-dos or a table in it. */
const readsPage = (value: string) => /^[\s-]*(?:from|table|page)\s*:/im.test(value);

export class WidgetView implements NodeView {
  readonly dom: HTMLElement;
  private readonly body: HTMLElement;
  private mounted: MountedWidget | null = null;

  constructor(
    private node: Node,
    private readonly view: EditorView,
    private readonly getPos: () => number | undefined,
    private readonly ctx: Ctx,
  ) {
    this.dom = el("div", "kasten-widget-block", { contentEditable: "false" });
    this.body = el("div", "kasten-widget-body");
    this.dom.append(this.body);
    const all = drawn.get(view) ?? new Set();
    drawn.set(view, all.add(this));
    this.dom.addEventListener("click", (event) => this.clicked(event));
    // A picked block can be dragged, but a slider in it moves by itself.
    this.dom.addEventListener("pointerdown", (event) => (this.dom.draggable = !(event.target instanceof Element && this.isControl(event.target))), true);
    const mount = linksOf(ctx).mountWidget;
    if (mount) this.mounted = mount(freshHost(this.body), this.spec(takeOpen(view, String(node.attrs.value))));
    else this.body.append(el("pre", "kasten-widget-text", { textContent: String(node.attrs.value) }));
  }

  update(node: Node): boolean {
    if (node.type !== this.node.type) return false;
    const changed = node.attrs.value !== this.node.attrs.value;
    this.node = node;
    if (changed) this.show();
    return true;
  }

  /** Keys, presses and drags inside a control are the widget's; a press beside them picks the block, as it does any other. */
  stopEvent(event: Event): boolean {
    if (!(event.target instanceof Element) || !this.body.contains(event.target)) return false;
    if (event.type === "mousedown" || event.type === "dragstart") return this.isControl(event.target);
    return !/^drag|^drop$/.test(event.type);
  }

  ignoreMutation(): boolean {
    return true;
  }

  destroy(): void {
    drawn.get(this.view)?.delete(this);
    const mounted = this.mounted;
    this.mounted = null;
    // The page may be going away inside React's own update: let it finish.
    if (mounted) queueMicrotask(mounted.unmount);
  }

  /** The page changed around it. */
  pageChanged(): void {
    if (readsPage(String(this.node.attrs.value))) this.show();
  }

  editableChanged(): void {
    this.show();
  }

  isPicked(): boolean {
    const { selection } = this.view.state;
    return selection instanceof NodeSelection && selection.from === this.getPos();
  }

  open(what: WidgetOpen): void {
    this.mounted?.show(this.spec(what));
  }

  private show(): void {
    this.mounted?.show(this.spec());
  }

  private isControl(target: Element): boolean {
    const control = target.closest(CONTROLS);
    return control !== null && this.body.contains(control);
  }

  private clicked(event: MouseEvent): void {
    if (!(event.target instanceof Element) || !this.body.contains(event.target) || this.isControl(event.target)) return;
    if (!this.view.editable) return;
    // Words picked in it with the pointer are being copied. A picked block is a selection too, but one that begins outside it.
    const words = getSelection();
    if (words && !words.isCollapsed && this.body.contains(words.anchorNode)) return;
    this.open("settings");
  }

  private spec(open?: WidgetOpen): WidgetSpec {
    const at = () => {
      const pos = this.getPos();
      return pos === undefined || this.view.isDestroyed ? undefined : pos;
    };
    return {
      source: String(this.node.attrs.value),
      editable: this.view.editable,
      ...(open ? { open } : {}),
      body: () => (this.view.isDestroyed ? "" : bodyOf(this.ctx, this.view.state.doc)),
      write: (source, gather) => {
        const pos = at();
        if (pos !== undefined && this.view.editable) writeWidget(this.view, pos, source, gather);
      },
      remove: () => {
        const pos = at();
        if (pos !== undefined && this.view.editable) deleteBlock(pos)(this.view.state, this.view.dispatch);
        if (!this.view.isDestroyed) this.view.focus();
      },
      leave: () => {
        const pos = at();
        if (pos === undefined) return;
        this.view.dispatch(this.view.state.tr.setSelection(NodeSelection.create(this.view.state.doc, pos)));
        this.view.focus();
      },
    };
  }
}

export const widgetView = $view(widgetSchema.node, (ctx) => (node, view, getPos) => new WidgetView(node, view, getPos, ctx));

/** The widgets follow the page's text a moment after it changed, and Enter on a picked one opens its settings. */
export const widgetKeys = $prose(
  () =>
    new Plugin({
      props: {
        handleKeyDown(view, event) {
          const { selection, tr } = view.state;
          if (event.key !== "Enter" || !(selection instanceof NodeSelection) || selection.node.type.name !== "widget" || !view.editable) return false;
          if (event.ctrlKey || event.metaKey || event.altKey) return false;
          if (event.shiftKey) {
            // Writing goes on under it.
            const paragraph = view.state.schema.nodes.paragraph!.create();
            tr.insert(selection.to, paragraph);
            view.dispatch(tr.setSelection(TextSelection.create(tr.doc, selection.to + 1)).scrollIntoView());
            return true;
          }
          for (const widget of drawn.get(view) ?? []) if (widget.isPicked()) widget.open("settings");
          return true;
        },
      },
      view(made) {
        let timer: ReturnType<typeof setTimeout> | undefined;
        let editable = made.editable;
        return {
          update(view, before) {
            const all = drawn.get(view);
            if (!all?.size) return;
            if (view.editable !== editable) for (const widget of all) widget.editableChanged();
            editable = view.editable;
            if (before.doc === view.state.doc) return;
            clearTimeout(timer);
            timer = setTimeout(() => {
              for (const widget of drawn.get(view) ?? []) widget.pageChanged();
            }, 300);
          },
          destroy: () => clearTimeout(timer),
        };
      },
    }),
);
