// How many open comments a line has, in the margin beside it. The counts stand
// over the page's right margin, outside the text, so the text never moves for
// them and nothing of them can be written into it. They are placed again, at
// most once a frame, when the text or its width changes.

import type { EditorView } from "@milkdown/kit/prose/view";

import { iconElement } from "../../../ui/icon-dom";
import { el } from "../editor/ui/dom";
import type { Spot } from "./comment-marks";

/** Lines of words this near are one line. */
const SAME_LINE = 12;
/** A count's height, in comment-marks.css. */
const HEIGHT = 20;

/** The comments that share a line, top to bottom; `top` is null where the words are not shown (in a folded section). */
export interface CountedLine {
  top: number;
  ids: string[];
}

export function linesOf(spots: readonly Spot[], topOf: (pos: number) => number | null): CountedLine[] {
  const lines: CountedLine[] = [];
  const tops = spots.flatMap(({ id, from }) => {
    const top = topOf(from);
    return top === null ? [] : [{ id, top }];
  });
  for (const { id, top } of tops.sort((a, b) => a.top - b.top)) {
    const last = lines.at(-1);
    if (last && top - last.top < SAME_LINE) last.ids.push(id);
    else lines.push({ top, ids: [id] });
  }
  return lines;
}

/** Moves a count at `top` down past what is already in the margin there (an agent's name, its Keep and Undo). */
export function clearOf(top: number, taken: readonly { top: number; bottom: number }[]): number {
  return [...taken].sort((a, b) => a.top - b.top).reduce((at, box) => (at < box.bottom && at + HEIGHT > box.top ? box.bottom + 2 : at), top);
}

export class CommentCounts {
  private readonly layer = el("div", "kasten-comment-counts");
  private spots: readonly Spot[] = [];
  private frame = 0;
  private readonly sized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => this.soon());

  constructor(
    private readonly view: EditorView,
    private readonly open: (ids: string[], button: HTMLElement) => void,
  ) {}

  show(spots: readonly Spot[]): void {
    const had = this.spots.length > 0;
    this.spots = spots;
    if (spots.length > 0 && !had) this.sized?.observe(this.view.dom);
    if (spots.length === 0 && had) this.sized?.disconnect();
    if (spots.length > 0 || had) this.soon();
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    this.sized?.disconnect();
    this.layer.remove();
  }

  private soon(): void {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  private readonly topOf = (pos: number): number | null => {
    try {
      const { top, bottom } = this.view.coordsAtPos(pos, 1);
      return bottom > top ? (top + bottom - HEIGHT) / 2 : null;
    } catch {
      // Nothing is laid out here.
      return null;
    }
  };

  private draw(): void {
    const { view, layer } = this;
    if (view.isDestroyed) return;
    if (this.spots.length === 0) return layer.remove();
    if (!layer.isConnected) view.dom.parentElement?.append(layer);
    const origin = layer.getBoundingClientRect();
    const lines = linesOf(this.spots, this.topOf);
    const taken = [...view.dom.querySelectorAll(".kasten-agent-badge, .kasten-agent-quick")].map((one) => one.getBoundingClientRect()).filter((box) => box.height > 0);
    // Buttons are kept from one drawing to the next, so the focus stays on one.
    while (layer.children.length > lines.length) layer.lastElementChild!.remove();
    while (layer.children.length < lines.length) layer.append(this.button());
    lines.forEach(({ top, ids }, i) => {
      const button = layer.children[i] as HTMLElement;
      button.dataset.ids = ids.join(" ");
      button.style.top = `${clearOf(top, taken) - origin.top}px`;
      button.lastElementChild!.textContent = String(ids.length);
      button.setAttribute("aria-label", ids.length === 1 ? "1 open comment on this line" : `${ids.length} open comments on this line`);
    });
    layer.style.left = `${view.dom.offsetLeft + view.dom.offsetWidth}px`;
  }

  private button(): HTMLElement {
    const button = el("button", "kasten-comment-count", { type: "button" });
    button.setAttribute("aria-haspopup", "dialog");
    button.append(iconElement("chat", 12), el("span", ""));
    // The caret stays where it is.
    button.addEventListener("mousedown", (event) => event.preventDefault());
    button.addEventListener("click", () => this.open(button.dataset.ids!.split(" "), button));
    return button;
  }
}
