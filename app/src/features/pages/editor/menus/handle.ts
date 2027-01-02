// Notion's block handle: "+" adds a block below (or above with Alt) and opens
// the slash menu there; the grip drags the block (block-drag.ts), and a click
// on it opens the block menu. It stands at the block that was pressed, in its
// text or beside it, and comes to another one once the mouse rests in the
// margin there. Passing over the page shows nothing, and it goes while
// something is typed. It finds blocks as Notion does (units.ts).

import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey, Selection } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { REST_MS } from "../../../../lib/motion";
import { iconElement } from "../../../../ui/icon-dom";
import { firstDividerOf, toggleFold } from "../sections/api";
import { START } from "../sections/model";
import { besideRiders } from "../talk/riders";
import { roomForMark } from "../talk/view";
import { el } from "../ui/dom";
import type { Popover } from "../ui/popover";
import { pressBlock, unitAt } from "./block-drag";
import { openBlockMenu } from "./block-menu";
import { pickedBlocks, type BlocksAt } from "./block-range";
import { gutterOf } from "./gutter";
import { startSlash } from "./slash";
import { blockUnit, type BlockAt } from "./units";

type Shown = BlockAt & { el: HTMLElement };

/** Where a block's first line of text may be, in order. */
const LINES = [":scope > .kasten-toggle-main > .kasten-toggle-title", ":scope > .kasten-callout-main > .kasten-callout-label", "p, h1, h2, h3, h4, h5, h6", ".cm-line"];

/** The head of something put into the page; one of Home's parts has that of its section. */
const HEADS = ".kasten-embed-head, .kasten-home-part :is(header, .kasten-home-capture, .kasten-home-part-none)";

/** What the handle lines up with: the first line of a block's text, or the head of something put into the page, which has texts of its own anywhere. */
function firstLine(block: HTMLElement, whole: boolean): { top: number; height: number } {
  const box = block.getBoundingClientRect();
  for (const el of block.querySelectorAll(HEADS)) {
    const head = el.getBoundingClientRect();
    if (head.height === 0) continue;
    if (head.top - box.top < head.height) return { top: head.top, height: head.height };
    break;
  }
  if (whole) return { top: box.top, height: 26 };
  let line: HTMLElement | null = null;
  if (block.matches("p, h1, h2, h3, h4, h5, h6")) line = block;
  for (const selector of LINES) {
    if (line) break;
    const found = block.querySelector<HTMLElement>(selector);
    if (found && found.getBoundingClientRect().height > 0) line = found;
  }
  if (!line) return { top: box.top, height: 26 };
  const style = getComputedStyle(line);
  const height = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.5 || 26;
  return { top: line.getBoundingClientRect().top + (Number.parseFloat(style.paddingTop) || 0), height };
}

/** How far into the margin a mouse that rests there brings the handle. */
const MARGIN = 72;
const HANDLE = 24;
/** The widths of "+" (and of the fold button), and of the grip (menus.css). */
const BUTTON = 22;
const GRIP = 18;
/** Between the handle and its block. */
const GAP = 3;
/** A table has handles of its own at its left edge; the block's goes left of them. */
const TABLE_HANDLES = 20;
/** What belongs to the page though it is drawn elsewhere: its menus. */
const MENUS = ".kasten-menu, .kasten-popup";

const MODIFIERS = new Set(["Shift", "Control", "Alt", "AltGraph", "Meta", "CapsLock"]);

/** Where the empty space left of a block starts: at the column before it, or at the pane's edge. */
function roomFrom(view: EditorView, block: HTMLElement): number {
  const before = block.closest(".kasten-column")?.previousElementSibling;
  const beside = before?.getBoundingClientRect();
  // Columns under each other have the page's own edge beside them.
  if (beside && beside.right <= block.getBoundingClientRect().left) return beside.right + GAP;
  return view.dom.closest(".kasten-page-main, [data-scroll-root]")?.getBoundingClientRect().left ?? 0;
}

/** Whether a press or the mouse is on the line between two columns. Right of its middle is the handle's place. */
function onColumnLine({ target, clientX }: MouseEvent): boolean {
  const gutter = target instanceof Element ? target.closest(".kasten-columns-gutter")?.getBoundingClientRect() : undefined;
  return gutter !== undefined && clientX <= gutter.left + gutter.width / 2 + 2;
}

/** The handle's plugin; its state dims the block being dragged. */
const handleKey = new PluginKey<DecorationSet>("kasten-block-handle");

class HandleView {
  private readonly root: HTMLElement;
  private readonly content: HTMLElement;
  private readonly add: HTMLButtonElement;
  private readonly grip: HTMLButtonElement;
  private readonly fold: HTMLButtonElement;
  private active: Shown | null = null;
  /** It came for the mouse in the margin, and goes as that leaves. */
  private passing = false;
  /** A press in or beside the text is on: the handle comes as it ends. */
  private pressed = false;
  /** Where the mouse was last: the browser also reports a move when the page moves under it. */
  private mouse = { x: -1, y: -1 };
  private rest: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;
  private readonly sizes: ResizeObserver | null;
  private dragging = false;
  private cancelDrag: (() => void) | null = null;
  private menu: Popover | null = null;

  constructor(private readonly view: EditorView) {
    this.root = view.dom.parentElement ?? document.body;
    this.content = el("div", "kasten-block-handle");
    this.content.dataset.show = "false";
    this.add = el("button", "kasten-handle-button kasten-handle-add", { type: "button" });
    this.add.append(iconElement("plus", 16, 2));
    // A click adds below, one with Alt above.
    this.add.setAttribute("aria-label", "Add block");
    this.grip = el("button", "kasten-handle-button kasten-handle-grip", { type: "button" });
    this.grip.append(iconElement("grip", 16, 2));
    // Dragged, it moves the block; pressed, it opens the block's menu.
    this.grip.setAttribute("aria-label", "Block menu");
    // Beside the "+" of a block above the first divider: folds that first
    // section, which has no divider of its own to carry the button.
    this.fold = el("button", "kasten-handle-button kasten-handle-fold", { type: "button", hidden: true });
    this.fold.append(iconElement("fold", 16, 2));
    this.fold.setAttribute("aria-label", "Fold section");
    this.content.append(this.fold, this.add, this.grip);
    this.root.appendChild(this.content);

    // Cancelling pointerdown also stops the mousedown that would select text.
    for (const button of [this.add, this.fold]) {
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
    }
    // The handle may have come under the first press of a double click in the margin.
    this.add.addEventListener("click", (event) => event.detail < 2 && this.addBlock(event.altKey));
    this.fold.addEventListener("click", () => toggleFold(this.view, START));
    this.grip.addEventListener("pointerdown", this.onGripDown);
    this.grip.addEventListener("click", () => this.openMenu());
    document.addEventListener("pointerdown", this.onDown, true);
    document.addEventListener("pointerup", this.onUp, true);
    document.addEventListener("mousemove", this.onMove, { passive: true });
    view.dom.addEventListener("keydown", this.onKey);
    // A picture that loads, a toggle that folds: the handle stays beside its block.
    this.sizes = typeof ResizeObserver === "function" ? new ResizeObserver(() => this.follow()) : null;
    this.sizes?.observe(view.dom);
  }

  update(view: EditorView, before: { doc: Node }): void {
    // What a press is about to show is looked up later anyway.
    if (this.active && !this.frame && view.state.doc !== before.doc) this.soon(() => this.follow());
  }

  destroy(): void {
    this.cancelDrag?.();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.rest);
    this.sizes?.disconnect();
    document.removeEventListener("pointerdown", this.onDown, true);
    document.removeEventListener("pointerup", this.onUp, true);
    document.removeEventListener("mousemove", this.onMove);
    this.view.dom.removeEventListener("keydown", this.onKey);
    this.menu?.close();
    this.content.remove();
  }

  private readonly onKey = (event: KeyboardEvent) => {
    // Alt held for "add above" is no typing.
    if (!MODIFIERS.has(event.key)) this.hide();
  };

  private readonly onDown = (event: PointerEvent) => {
    const { target } = event;
    if (!(target instanceof Element) || this.content.contains(target)) return;
    clearTimeout(this.rest);
    const here = this.view.dom.contains(target) || gutterOf(this.view, target) !== null;
    this.pressed = here && event.button === 0 && !onColumnLine(event);
    // A press elsewhere leaves the page.
    if (!here && !this.root.contains(target) && !target.closest(MENUS)) this.hide();
  };

  private readonly onUp = ({ clientX, clientY }: PointerEvent) => {
    if (!this.pressed) return;
    this.pressed = false;
    // Once the caret, or the selection, is where the press put it.
    this.soon(() => this.stand(this.blockAt(clientX, clientY)));
  };

  private readonly onMove = (event: MouseEvent) => {
    const { clientX: x, clientY: y, target } = event;
    const still = x === this.mouse.x && y === this.mouse.y;
    this.mouse = { x, y };
    // Still while text is being selected, a block dragged or its menu open.
    if (still || event.buttons !== 0 || this.dragging || this.menu?.isOpen || !(target instanceof Element) || this.content.contains(target)) return;
    clearTimeout(this.rest);
    if (this.passing && !this.beside(this.active, x, y)) this.hide();
    if (!onColumnLine(event) && (this.root.contains(target) || gutterOf(this.view, target))) this.rest = setTimeout(() => this.arrive(x, y), REST_MS);
  };

  /** The mouse rests: where that is in the margin beside a block, the handle comes to this one. */
  private arrive(x: number, y: number): void {
    const found = this.view.dom.isConnected ? unitAt(this.view, y, x) : null;
    if (!found || found.el === this.active?.el || !this.beside(found, x, y)) return;
    this.stand(found);
    this.passing = this.active !== null;
  }

  /** Whether a point is in the margin beside a block. */
  private beside(block: Shown | null, x: number, y: number): boolean {
    const box = block?.el.getBoundingClientRect();
    return box !== undefined && y >= box.top && y <= box.bottom && x < box.left && x >= box.left - MARGIN;
  }

  /** The innermost block at a point in the text or beside it; below the text, where a new line was begun, the one with the caret. */
  private blockAt(x: number, y: number): Shown | null {
    const box = this.view.dom.getBoundingClientRect();
    return (y >= box.top && y <= box.bottom ? unitAt(this.view, y, x) : null) ?? this.atCaret();
  }

  private atCaret(): Shown | null {
    const { selection, doc } = this.view.state;
    const { $from, from } = selection;
    const at = blockUnit(doc, pickedBlocks(selection)?.from ?? ($from.depth > 0 ? $from.before() : from));
    return this.drawn(at);
  }

  private drawn(at: BlockAt | null): Shown | null {
    const dom = at && this.view.nodeDOM(at.pos);
    return at && dom instanceof HTMLElement ? { ...at, el: dom } : null;
  }

  private soon(act: () => void): void {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.dragging && this.view.dom.isConnected) act();
    });
  }

  /** Something changed in the page: the handle goes where its block is by now, or where the caret is when that is another one. */
  private follow(): void {
    const { active, view } = this;
    if (!active || this.dragging) return;
    if (!view.dom.contains(active.el)) return this.stand(view.hasFocus() ? this.atCaret() : null);
    const inside = view.posAtDOM(active.el, 0);
    const pos = [inside - 1, inside].find((at) => at >= 0 && view.nodeDOM(at) === active.el);
    const node = pos === undefined ? null : view.state.doc.nodeAt(pos);
    this.stand(node ? { pos: pos!, node, el: active.el } : null);
  }

  /** Puts the handle beside a block, or takes it away. */
  private stand(block: Shown | null): void {
    if (!block || !this.view.editable || block.el.getBoundingClientRect().height === 0) return this.hide();
    this.passing = false;
    this.show(block);
  }

  private show(active: Shown): void {
    const block = active.el.getBoundingClientRect();
    const root = this.root.getBoundingClientRect();
    const line = firstLine(active.el, active.node.isAtom);
    // The first section's fold button, for blocks above the first divider.
    const first = firstDividerOf(this.view.state);
    const folds = first !== null && active.pos < first;
    // Where there is no room for all of it (between columns) the grip stands alone, and never over the text beside it.
    const mark = roomForMark(this.root);
    const free = block.left - roomFrom(this.view, active.el) - mark;
    // The narrowest pages have just the grip's width beside the text.
    const gap = Math.max(0, Math.min(GAP, free - GRIP));
    const room = free - gap;
    const aside = active.node.type.name === "table" && room >= TABLE_HANDLES + GRIP ? TABLE_HANDLES : 0;
    if (room - aside < GRIP) return this.hide();
    const both = room - aside >= BUTTON + GRIP;
    this.fold.hidden = !(folds && room - aside >= 2 * BUTTON + GRIP);
    this.add.hidden = !both;
    this.active = active;
    const width = GRIP + (both ? BUTTON : 0) + (this.fold.hidden ? 0 : BUTTON);
    const left = block.left - root.left - width - gap - aside - mark;
    const top = line.top - root.top + (Math.min(line.height, 40) - HANDLE) / 2;
    this.content.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    this.content.dataset.show = "true";
  }

  private hide(): void {
    clearTimeout(this.rest);
    this.content.dataset.show = "false";
    this.active = null;
    this.passing = false;
  }

  /** The block under the handle, selected whole, as a press on the grip does in Notion. */
  private selectBlock(): NodeSelection | null {
    const active = this.active;
    if (!active || !NodeSelection.isSelectable(active.node)) return null;
    const { state } = this.view;
    if (state.doc.nodeAt(active.pos) !== active.node) return null;
    const selection = NodeSelection.create(state.doc, active.pos);
    this.view.dispatch(state.tr.setSelection(selection));
    this.view.focus();
    return selection;
  }

  /** The blocks selected as a range, when the block under the handle is one of them. */
  private heldRange(): BlocksAt | null {
    const picked = pickedBlocks(this.view.state.selection);
    const active = this.active;
    return picked && picked.count > 1 && active && active.pos >= picked.from && active.pos < picked.to ? picked : null;
  }

  /** A press on the grip selects the block, and drags it once the pointer
   * travels; on one of several selected blocks it drags them all. */
  private readonly onGripDown = (event: PointerEvent) => {
    const active = this.active;
    if (event.button !== 0 || !active || this.cancelDrag) return;
    // No focus on the grip and no text selection: the block is what is held.
    event.preventDefault();
    this.passing = false;
    const range = this.heldRange();
    if (!range) this.selectBlock();
    const { view } = this;
    this.cancelDrag = pressBlock({
      view,
      root: this.root,
      source: active,
      ...(range ? { range } : {}),
      event,
      onLift: (blocks) => {
        this.dragging = blocks !== null;
        view.dom.dataset.dragging = String(this.dragging);
        if (blocks) this.content.dataset.show = "false";
        view.dispatch(view.state.tr.setMeta(handleKey, blocks));
        // What was carried is still selected where it lies now, and has the handle beside it.
        if (!blocks) this.soon(() => this.stand(this.atCaret()));
      },
      onEnd: () => {
        this.dragging = false;
        this.cancelDrag = null;
      },
    });
  };

  private addBlock(above: boolean): void {
    const active = this.active;
    if (!active) return;
    const { view } = this;
    const { state } = view;
    const { pos, node } = active;
    // An empty paragraph is already a place to type.
    if (node.type.name === "paragraph" && node.content.size === 0) {
      startSlash(view, pos + 1);
    } else {
      // Inside a list the new paragraph gets wrapped in a list item; type where it lands.
      const at = besideRiders(state.doc, above ? pos : pos + node.nodeSize);
      const tr = state.tr.insert(at, state.schema.nodes.paragraph!.create());
      const target = Selection.findFrom(tr.doc.resolve(at), 1, true);
      if (!target) return;
      view.dispatch(tr);
      startSlash(view, target.from);
    }
    this.hide();
  }

  private openMenu(): void {
    const active = this.active;
    if (!active) return;
    this.menu?.close();
    this.menu = openBlockMenu(this.view, active.pos, () => this.grip.getBoundingClientRect(), this.heldRange() ?? undefined);
  }
}

/** Kasten's block handle, as a ProseMirror plugin view. */
export const blockHandle = $prose(
  () =>
    new Plugin({
      key: handleKey,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, lifted) {
          const blocks = tr.getMeta(handleKey) as BlockAt[] | null | undefined;
          if (blocks === undefined) return lifted.map(tr.mapping, tr.doc);
          return blocks ? DecorationSet.create(tr.doc, blocks.map((block) => Decoration.node(block.pos, block.pos + block.node.nodeSize, { class: "kasten-block-lifted" }))) : DecorationSet.empty;
        },
      },
      props: { decorations: (state) => handleKey.getState(state) },
      view: (view) => new HandleView(view),
    }),
);
