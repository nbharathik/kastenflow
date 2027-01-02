// A table in a page, drawn with plain elements: the table in a box of its own
// that scrolls sideways when it is too wide, and what is laid over it. A click
// in a cell puts the caret there and shows the handles and "+" bars of its row
// and column (handles.ts): one set for the whole table, made at the first
// click, so that a long table opens as fast as its text.
//
// Cells selected together are one area: one element with one tint and one
// outline, laid over them, rather than a mark on every cell.

import "./table.css";

import { tableSchema } from "@milkdown/kit/preset/gfm";
import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { CellSelection, selectedRect } from "@milkdown/kit/prose/tables";
import type { EditorView, NodeView, ViewMutationRecord } from "@milkdown/kit/prose/view";
import { $prose, $view } from "@milkdown/kit/utils";

import { el } from "../ui/dom";
import type { Axis, Span } from "./edit";
import { TableHandles } from "./handles";

/** Cells from row `top` to before `bottom`, and from column `left` to before `right`. */
export interface Cells {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const views = new WeakMap<globalThis.Node, TableBlockView>();

/** Something laid over the cells, which never takes a click. */
function layer(className: string): HTMLElement {
  const made = el("div", className, { contentEditable: "false" });
  made.setAttribute("aria-hidden", "true");
  return made;
}

export class TableBlockView implements NodeView {
  readonly dom: HTMLElement;
  readonly contentDOM: HTMLElement;
  /** The box the table scrolls sideways in. */
  readonly scroller: HTMLElement;
  private readonly table: HTMLTableElement;
  private readonly sizes: ResizeObserver;
  private handles: TableHandles | null = null;
  private outline: HTMLElement | null = null;
  private picked: Cells | null = null;

  constructor(
    private node: Node,
    readonly view: EditorView,
    readonly getPos: () => number | undefined,
  ) {
    this.dom = el("div", "milkdown-table-block");
    this.scroller = el("div", "kasten-page-table-scroll");
    this.table = el("table", "kasten-page-table");
    this.contentDOM = el("tbody", "content-dom");
    this.contentDOM.setAttribute("data-content-dom", "true");
    this.table.append(this.contentDOM);
    this.scroller.append(this.table);
    this.dom.append(this.scroller);
    this.table.addEventListener("click", this.onClick);
    this.dom.addEventListener("dragstart", this.onDragStart);
    this.scroller.addEventListener("scroll", this.onScroll, { passive: true });
    this.sizes = new ResizeObserver(() => {
      this.fade();
      this.drawPicked();
    });
    this.sizes.observe(this.scroller);
    this.sizes.observe(this.table);
    views.set(this.dom, this);
  }

  update(node: Node): boolean {
    if (node.type !== this.node.type) return false;
    if (node !== this.node) this.handles?.changed();
    this.node = node;
    return true;
  }

  /** Presses on the handles are theirs; everything in a cell is the editor's. */
  stopEvent(event: Event): boolean {
    return event.target instanceof globalThis.Node && !this.table.contains(event.target);
  }

  ignoreMutation(mutation: ViewMutationRecord): boolean {
    if (mutation.type === "selection") return false;
    return !this.contentDOM.contains(mutation.target) || (mutation.target === this.contentDOM && mutation.type === "attributes");
  }

  destroy(): void {
    this.handles?.destroy();
    this.sizes.disconnect();
    this.table.removeEventListener("click", this.onClick);
    this.dom.removeEventListener("dragstart", this.onDragStart);
    this.scroller.removeEventListener("scroll", this.onScroll);
    views.delete(this.dom);
  }

  /** What the table says now. */
  get current(): Node {
    return this.node;
  }

  /** The cell drawn at (`row`, `col`), or the last of a row that is shorter. */
  cellAt(row: number, col: number): HTMLElement | null {
    const cells = this.contentDOM.children[row]?.children;
    return (cells?.[Math.min(col, cells.length - 1)] as HTMLElement | undefined) ?? null;
  }

  /** Which cell `target` is in. */
  placeOf(target: Element | null): { row: number; col: number } | null {
    const cell = target?.closest<HTMLTableCellElement>("td, th");
    const row = cell?.parentElement as HTMLTableRowElement | null | undefined;
    return cell && row?.parentElement === this.contentDOM ? { row: row.sectionRowIndex, col: cell.cellIndex } : null;
  }

  /** Draws the one area round `cells`, or none. */
  pick(cells: Cells | null): void {
    this.picked = cells;
    this.drawPicked();
  }

  /** Where rows or columns are, measured from the table's top left corner. */
  boxOf(axis: Axis, span: Span): { left: number; top: number; width: number; height: number } | null {
    const all = { top: 0, bottom: this.node.childCount, left: 0, right: this.node.firstChild?.childCount ?? 1 };
    return this.areaOf(axis === "row" ? { ...all, top: span.from, bottom: span.to } : { ...all, left: span.from, right: span.to });
  }

  private areaOf(cells: Cells): { left: number; top: number; width: number; height: number } | null {
    const first = this.cellAt(cells.top, cells.left)?.getBoundingClientRect();
    const last = this.cellAt(cells.bottom - 1, cells.right - 1)?.getBoundingClientRect();
    if (!first || !last) return null;
    const box = this.table.getBoundingClientRect();
    return { left: first.left - box.left, top: first.top - box.top, width: last.right - first.left, height: last.bottom - first.top };
  }

  private drawPicked(): void {
    const area = this.picked && this.areaOf(this.picked);
    if (!area) {
      this.outline?.remove();
      this.outline = null;
      return;
    }
    if (!this.outline) {
      this.outline = layer("kasten-page-table-picked");
      this.scroller.append(this.outline);
    }
    placeLayer(this.outline, area);
  }

  /** Soft edges only on a side with more of the table to see. */
  private fade(): void {
    const { scrollLeft, scrollWidth, clientWidth } = this.scroller;
    this.scroller.classList.toggle("has-more-left", scrollLeft > 1);
    this.scroller.classList.toggle("has-more-right", scrollLeft + clientWidth < scrollWidth - 1);
  }

  private readonly onScroll = () => {
    this.fade();
    this.handles?.changed();
  };

  /** A drag from inside selected cells selects anew. The browser would carry their words away and drop them as a second table. */
  private readonly onDragStart = (event: DragEvent) => {
    if (!(this.view.state.selection instanceof CellSelection)) return;
    event.preventDefault();
    event.stopPropagation();
  };

  private readonly onClick = (event: MouseEvent) => {
    const cell = event.target instanceof Element ? this.placeOf(event.target) : null;
    // Several cells or words were selected, or the page is only read.
    if (!cell || !this.view.editable || this.view.state.selection instanceof CellSelection) return;
    this.handles ??= new TableHandles(this);
    this.handles.showAt(cell);
  };
}

/** Lays `made` over `area`, in the scrolled box. */
export function placeLayer(made: HTMLElement, area: { left: number; top: number; width: number; height: number }): void {
  made.style.transform = `translate(${area.left}px, ${area.top}px)`;
  made.style.width = `${area.width}px`;
  made.style.height = `${area.height}px`;
}

export { layer as tableLayer };

/** Tells the table with cells selected to draw them as one area, and the one before to stop. */
class PickedCells {
  private shown: TableBlockView | null = null;

  constructor(view: EditorView) {
    this.update(view);
  }

  update(view: EditorView): void {
    const { selection } = view.state;
    let next: TableBlockView | null = null;
    if (selection instanceof CellSelection) {
      const { tableStart, top, bottom, left, right } = selectedRect(view.state);
      const dom = view.nodeDOM(tableStart - 1);
      next = (dom && views.get(dom)) ?? null;
      next?.pick({ top, bottom, left, right });
    }
    if (this.shown !== next) this.shown?.pick(null);
    this.shown = next;
  }

  destroy(): void {
    this.shown?.pick(null);
  }
}

const pickedCells = $prose(() => new Plugin({ key: new PluginKey("KASTEN_TABLE_PICKED"), view: (view) => new PickedCells(view) }));

export const tableView = [$view(tableSchema.node, () => (node, view, getPos) => new TableBlockView(node, view, getPos)), pickedCells];
