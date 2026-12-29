// What the picked cells of a table add up to, as a spreadsheet says it: a small
// line at the foot of the table while two numbers or more are picked. It is
// view only; nothing of it is in the page.

import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, type EditorState } from "@milkdown/kit/prose/state";
import { CellSelection } from "@milkdown/kit/prose/tables";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import "./sum.css";

import { el } from "../ui/dom";
import { cellText } from "./grid";

interface Amount {
  value: number;
  /** Digits after the point, as written. */
  places: number;
  /** What stands before and after the digits: "€", "%", " kg". */
  before: string;
  after: string;
}

/** `1200`, `-3.5`, `1,200.50`, `€12`, `40%`, `3 kg`; anything else, `10,5` and dates too, is no number here. */
export function amountOf(text: string): Amount | null {
  const m = /^([-+]?)(\p{Sc}?)\s?([-+]?)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(\s?(?:%|\p{Sc}|\p{L}{1,4}))?$/u.exec(text.trim());
  if (!m || (m[1] && m[3])) return null;
  const digits = m[4]!.replaceAll(",", "") + (m[5] ?? "");
  const value = Number(digits) * (m[1] === "-" || m[3] === "-" ? -1 : 1);
  return { value, places: (m[5]?.length ?? 1) - 1, before: m[2] ?? "", after: m[6] ?? "" };
}

const written = (value: number, places: number, unit: Amount): string =>
  `${value < 0 ? "-" : ""}${unit.before}${Math.abs(value).toLocaleString("en", { maximumFractionDigits: places })}${unit.after}`;

/** The line for these cells: null for fewer than two numbers, or when they are not of one unit. */
export function sumLine(texts: readonly string[]): string | null {
  const found = texts.flatMap((text) => amountOf(text) ?? []);
  const unit = found[0];
  if (!unit || found.length < 2 || found.some((a) => a.before !== unit.before || a.after.trim() !== unit.after.trim())) return null;
  const places = Math.max(...found.map((a) => a.places));
  const sum = found.reduce((total, a) => total + a.value, 0);
  return `Sum ${written(sum, places, unit)} · Average ${written(sum / found.length, Math.min(places + 2, 10), unit)} · ${found.length} numbers`;
}

/** The words for the cells picked in `state`. */
export function sumOf({ selection }: EditorState): string | null {
  if (!(selection instanceof CellSelection)) return null;
  const texts: string[] = [];
  selection.forEachCell((cell: Node) => void texts.push(cellText(cell)));
  return sumLine(texts);
}

class SumView {
  private readonly line = el("div", "kasten-table-sum");

  constructor(view: EditorView) {
    this.line.setAttribute("aria-hidden", "true");
    view.dom.parentElement?.append(this.line);
    this.update(view);
  }

  update(view: EditorView, before?: EditorState): void {
    if (before && before.selection.eq(view.state.selection) && before.doc.eq(view.state.doc)) return;
    const text = view.hasFocus() ? sumOf(view.state) : null;
    this.line.dataset.show = String(text !== null);
    if (text === null) return;
    this.line.textContent = text;
    const { selection } = view.state;
    const table = view.domAtPos((selection as CellSelection).$anchorCell.start(-1)).node.parentElement?.closest("table");
    const root = this.line.offsetParent;
    if (!table || !root) return;
    // Under the table, at its right edge as it is seen: a wide table scrolls inside its own box.
    const [box, around] = [table.getBoundingClientRect(), root.getBoundingClientRect()];
    const right = Math.min(box.right, view.dom.getBoundingClientRect().right);
    this.line.style.transform = `translate(${Math.round(right - around.left)}px, ${Math.round(box.bottom - around.top)}px) translateX(-100%)`;
  }

  destroy(): void {
    this.line.remove();
  }
}

export const tableSum = $prose(() => new Plugin({ key: new PluginKey("KASTEN_TABLE_SUM"), view: (view) => new SumView(view) }));
