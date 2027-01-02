// The handles of a table: a small grey one at the left edge for the row that
// was clicked into and one at the top edge for its column, and a thin "+" bar
// at the bottom with a click into the last row, at the right edge with one
// into the last column. The pointer passing over a table shows nothing. They
// stand on the border or outside it, never over the words, and go with the
// first key or a click elsewhere.
//
// A press on a handle picks its row or column, a click opens its menu, and a
// drag moves it (drag.ts). All of it is in the block menu too (Ctrl+/).

import { CellSelection } from "@milkdown/kit/prose/tables";

import { iconElement } from "../../../../ui/icon-dom";
import { closesWith } from "../ui/close-with-editor";
import { el } from "../ui/dom";
import { Popover } from "../ui/popover";
import { pressLine } from "./drag";
import { append, moveTo, pick, type Axis, type Span } from "./edit";
import { cellText } from "./grid";
import { lineSections } from "./handle-menu";
import { tableAround } from "./ops";
import type { TableBlockView } from "./view";

/** A column seen less than this at the side has no handle. */
const LEAST = 20;

const show = (button: HTMLElement, on: boolean) => {
  button.dataset.show = String(on);
};

export class TableHandles {
  private readonly grips: Record<Axis, HTMLButtonElement>;
  private readonly bars: Record<Axis, HTMLButtonElement>;
  /** The cell clicked into, while they are shown. */
  private at: { row: number; col: number } | null = null;
  private frame = 0;
  private menu: Popover | null = null;
  private cancelDrag: (() => void) | null = null;

  constructor(private readonly owner: TableBlockView) {
    this.grips = { row: this.grip("row"), column: this.grip("column") };
    this.bars = { row: this.bar("row"), column: this.bar("column") };
    owner.dom.append(this.grips.row, this.grips.column, this.bars.row, this.bars.column);
  }

  destroy(): void {
    this.cancelDrag?.();
    this.menu?.close();
    cancelAnimationFrame(this.frame);
    this.listen(false);
    for (const button of [...Object.values(this.grips), ...Object.values(this.bars)]) button.remove();
  }

  /** Shows them for the cell that was clicked into. */
  showAt(cell: { row: number; col: number }): void {
    if (this.busy) return;
    this.at = cell;
    this.listen(true);
    this.place();
  }

  /** The table changed or was scrolled: what is shown finds its place again. */
  changed(): void {
    if (this.at && !this.frame) this.frame = requestAnimationFrame(this.again);
  }

  hide(): void {
    if (this.busy) return;
    this.at = null;
    this.listen(false);
    for (const button of [...Object.values(this.grips), ...Object.values(this.bars)]) show(button, false);
  }

  private listen(on: boolean): void {
    const window = this.owner.dom.ownerDocument.defaultView;
    for (const event of ["keydown", "pointerdown"]) window?.[on ? "addEventListener" : "removeEventListener"](event, this.onElsewhere, true);
  }

  private get busy(): boolean {
    return this.cancelDrag !== null || (this.menu?.isOpen ?? false);
  }

  /** A key, or a press anywhere but on them. One in another cell shows them there as it ends (view.ts). */
  private readonly onElsewhere = (event: Event) => {
    const { target } = event;
    if (event instanceof KeyboardEvent ? ["Control", "Shift", "Alt", "Meta"].includes(event.key) : target instanceof Element && target.closest(".kasten-page-table-grip, .kasten-page-table-add")) return;
    this.hide();
  };

  private readonly again = () => {
    this.frame = 0;
    if (!this.busy && this.owner.dom.isConnected) this.place();
  };

  /** Puts both handles beside the row and the column they are for, and a bar where that is the last. */
  private place(): void {
    const { owner, at, grips, bars } = this;
    const cell = at && owner.cellAt(at.row, at.col);
    if (!cell) return this.hide();
    show(bars.row, at.row === owner.current.childCount - 1);
    show(bars.column, at.col === (owner.current.firstChild?.childCount ?? 1) - 1);
    const root = owner.dom.getBoundingClientRect();
    const box = owner.scroller.getBoundingClientRect();
    const rect = cell.getBoundingClientRect();
    grips.row.style.transform = `translate(0, ${rect.top - root.top + (rect.height - grips.row.offsetHeight) / 2}px)`;
    show(grips.row, true);
    // The middle of the part of the column that is in view.
    const left = Math.max(rect.left, box.left);
    const right = Math.min(rect.right, box.right);
    grips.column.style.transform = `translate(${(left + right - grips.column.offsetWidth) / 2 - root.left}px, 0)`;
    show(grips.column, right - left >= LEAST);
    this.name();
  }

  private name(): void {
    if (!this.at) return;
    const { row, col } = this.at;
    const title = this.owner.current.firstChild?.maybeChild(col);
    this.grips.row.setAttribute("aria-label", row === 0 ? "Header row" : `Row ${row + 1}`);
    this.grips.column.setAttribute("aria-label", `Column ${(title && cellText(title)) || col + 1}`);
  }

  private button(className: string): HTMLButtonElement {
    const button = el("button", className, { type: "button", contentEditable: "false", tabIndex: -1 });
    show(button, false);
    return button;
  }

  private grip(axis: Axis): HTMLButtonElement {
    const button = this.button(`kasten-page-table-grip is-${axis}`);
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("pointerdown", (event) => this.press(axis, event));
    button.addEventListener("click", () => this.open(axis));
    return button;
  }

  private bar(axis: Axis): HTMLButtonElement {
    const button = this.button(`kasten-page-table-add is-${axis}`);
    button.append(iconElement("plus", 12, 2));
    button.setAttribute("aria-label", `Add ${axis}`);
    // The caret stays where it is until the new row or column takes it.
    button.addEventListener("pointerdown", (event) => event.preventDefault());
    button.addEventListener("click", () => {
      const { view } = this.owner;
      const pos = this.owner.getPos();
      const tr = pos === undefined || !view.editable ? null : append(view.state, pos, axis);
      if (!tr) return;
      view.dispatch(tr.scrollIntoView());
      view.focus();
    });
    return button;
  }

  /** Selects the row or column of the handle, or keeps the several picked whole that it is one of. */
  private hold(axis: Axis): { pos: number; span: Span } | null {
    const { at, owner } = this;
    const { view } = owner;
    const pos = owner.getPos();
    if (!at || pos === undefined || !view.editable) return null;
    const index = axis === "row" ? at.row : at.col;
    const { selection } = view.state;
    const here = selection instanceof CellSelection ? tableAround(view.state) : null;
    if (here?.pos === pos && selection instanceof CellSelection && (axis === "row" ? selection.isRowSelection() : selection.isColSelection())) {
      const { rect } = here;
      const span = axis === "row" ? { from: rect.top, to: rect.bottom } : { from: rect.left, to: rect.right };
      if (index >= span.from && index < span.to) return { pos, span };
    }
    const span = { from: index, to: index + 1 };
    view.dispatch(pick(view.state.tr, pos, axis, span));
    view.focus();
    return { pos, span };
  }

  private press(axis: Axis, event: PointerEvent): void {
    // No focus on the handle and no text selection: the row is what is held.
    event.preventDefault();
    if (event.button !== 0 || this.cancelDrag) return;
    const held = this.hold(axis);
    // The header is always the first row, so it is not carried away.
    if (!held || (axis === "row" && held.span.from === 0)) return;
    const { owner } = this;
    let lifted = false;
    this.cancelDrag = pressLine({
      owner,
      axis,
      span: held.span,
      grip: this.grips[axis],
      event,
      onLift: () => {
        lifted = true;
        show(this.grips[axis === "row" ? "column" : "row"], false);
        show(this.bars.row, false);
        show(this.bars.column, false);
      },
      onDrop: (gap) => {
        const pos = owner.getPos();
        const tr = pos === undefined ? null : moveTo(owner.view.state, pos, axis, held.span, gap);
        if (tr) owner.view.dispatch(tr);
      },
      onEnd: () => {
        this.cancelDrag = null;
        if (lifted) this.hide();
      },
    });
  }

  private open(axis: Axis): void {
    const { view } = this.owner;
    if (this.menu?.isOpen || !this.hold(axis)) return;
    const grip = this.grips[axis];
    show(this.grips[axis === "row" ? "column" : "row"], false);
    show(this.bars.row, false);
    show(this.bars.column, false);
    grip.setAttribute("aria-expanded", "true");
    const menu = new Popover(lineSections(view, axis), {
      anchor: () => grip.getBoundingClientRect(),
      ownKeys: true,
      label: `${grip.getAttribute("aria-label") ?? "Table"} menu`,
      onClose: () => {
        grip.setAttribute("aria-expanded", "false");
        this.menu = null;
        this.hide();
        if (!view.isDestroyed) view.focus();
      },
    });
    this.menu = closesWith(view, menu);
  }
}
