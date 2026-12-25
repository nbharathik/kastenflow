// The talk's part that lives beside the text: who listens to the caret and to
// edits, the block under the pointer, what is in view on a very long page,
// and on which side of the text the marks stand.

import type { EditorState } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { scrollMotion } from "../../../../lib/motion";
import { scrollerOf } from "../../../../ui/pointer-drag";
import { revealPos } from "../sections/api";
import { registerTalkEditor, type TalkEditor, type TalkSpot } from "./api";
import { flipPicked } from "./flip";
import { MANY, talkKey, type TalkMeta } from "./key";
import { lookChange, placeOf, spotOf } from "./places";

/** How far into the margins the pointer is still beside a block, as for the block's handle. */
const MARGIN = 72;
/** The room a mark takes beside the text, and the room it and the block's handle need together. */
const MARK = 24;
const BOTH = 68;
/** Blocks above and below what is in view that have their marks, and how near their end may come before there are more. */
const AHEAD = 40;
const LEAST = 10;
/** How long after a press, in ms, the browser may still tell where the caret went. */
const SETTLE = 60;

/** The left edge of what cuts the page off at its side. */
function leftEdge(dom: HTMLElement): number {
  for (let at = dom.parentElement; at; at = at.parentElement) if (getComputedStyle(at).overflowX !== "visible") return at.getBoundingClientRect().left;
  return 0;
}

/** How much further out the block's handle stands to leave the mark its place. */
export const roomForMark = (root: HTMLElement): number => (root.dataset.talk === "left" ? MARK : 0);

export class TalkView {
  private readonly spots = new Set<(spot: TalkSpot) => void>();
  private readonly edits = new Set<() => void>();
  private last: TalkSpot | null = null;
  private pointer: { x: number; y: number } | null = null;
  private frame = 0;
  private on = false;
  /** A mouse button is down, or was a moment ago: the browser is placing the caret, and drawing anew would undo that. */
  private held = false;
  private release: ReturnType<typeof setTimeout> | undefined;
  private readonly forget: () => void;
  private readonly root: HTMLElement | null;
  private sizes: ResizeObserver | null = null;

  constructor(private readonly view: EditorView) {
    this.root = view.dom.parentElement;
    this.forget = registerTalkEditor(view.dom, {
      editor: this.editor(),
      set: (on, isSpoken) => {
        const rule = on ? isSpoken : null;
        if (talkKey.getState(view.state)?.rule !== rule) this.send({ talk: rule });
      },
    });
  }

  private send(meta: TalkMeta): void {
    this.view.dispatch(this.view.state.tr.setMeta(talkKey, meta).setMeta("addToHistory", false));
  }

  private editor(): TalkEditor {
    const { view } = this;
    return {
      spot: () => spotOf(view.state),
      onSpot: (cb) => {
        if (this.spots.size === 0) this.last = spotOf(view.state);
        this.spots.add(cb);
        return () => void this.spots.delete(cb);
      },
      onEdit: (cb) => {
        this.edits.add(cb);
        return () => void this.edits.delete(cb);
      },
      goTo: (section, block) => this.goTo(section, block),
      setLook: (section, look, part = 0) => {
        const tr = view.editable ? lookChange(view.state, section, look, part) : null;
        if (tr) view.dispatch(tr);
      },
      toggle: () => flipPicked(view) !== null,
    };
  }

  private goTo(section: number, block?: number): void {
    const { view } = this;
    const place = placeOf(view.state.doc, section, block);
    if (!place) return;
    revealPos(view, place.pos);
    view.dispatch(view.state.tr.setSelection(place.selection));
    // The editor's own focus does not scroll, so the page glides there from where it is.
    view.focus();
    const dom = view.nodeDOM(place.pos);
    if (!(dom instanceof HTMLElement)) return;
    const at = dom.getBoundingClientRect();
    const box = scrollerOf(view.dom)?.getBoundingClientRect();
    if (box && at.top >= box.top && at.bottom <= box.bottom) return;
    dom.scrollIntoView?.({ block: section === 0 ? "center" : "start", behavior: scrollMotion() });
  }

  update(view: EditorView, before: EditorState): void {
    const now = talkKey.getState(view.state);
    if ((now?.rule ?? null) !== null !== this.on) this.turn(!this.on);
    if (this.on && now?.near === null && view.state.doc.childCount > MANY) this.schedule();
    if (view.state.doc !== before.doc) for (const cb of [...this.edits]) cb();
    if (this.spots.size === 0 || (view.state.doc === before.doc && view.state.selection.eq(before.selection))) return;
    const spot = spotOf(view.state);
    if (spot.section === this.last?.section && spot.block === this.last.block) return;
    this.last = spot;
    for (const cb of [...this.spots]) cb(spot);
  }

  destroy(): void {
    this.forget();
    this.turn(false);
    this.spots.clear();
    this.edits.clear();
  }

  /** Listens to the pointer and to scrolling only while the page is a talk. */
  private turn(on: boolean): void {
    this.on = on;
    if (on) {
      document.addEventListener("mousemove", this.onMove, { passive: true });
      document.addEventListener("mousedown", this.onPress, true);
      document.addEventListener("mouseup", this.onPress, true);
      document.addEventListener("scroll", this.onScroll, { passive: true, capture: true });
      this.sizes = typeof ResizeObserver === "function" ? new ResizeObserver(() => this.side()) : null;
      this.sizes?.observe(this.view.dom);
      this.side();
      return;
    }
    document.removeEventListener("mousemove", this.onMove);
    document.removeEventListener("mousedown", this.onPress, true);
    document.removeEventListener("mouseup", this.onPress, true);
    clearTimeout(this.release);
    this.held = false;
    document.removeEventListener("scroll", this.onScroll, true);
    this.sizes?.disconnect();
    this.sizes = null;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (this.root) delete this.root.dataset.talk;
  }

  /** At the left, inside the block's handle, where there is room for both; else in the other margin. */
  private side(): void {
    if (!this.root) return;
    const { dom } = this.view;
    const side = dom.getBoundingClientRect().left - leftEdge(dom) >= BOTH ? "left" : "right";
    if (this.root.dataset.talk !== side) this.root.dataset.talk = side;
  }

  private readonly onMove = (event: MouseEvent) => {
    // Still while text is being selected or a block dragged.
    if (event.buttons !== 0) return;
    this.pointer = { x: event.clientX, y: event.clientY };
    this.schedule();
  };

  private readonly onPress = (event: MouseEvent) => {
    clearTimeout(this.release);
    if (event.type === "mousedown") this.held = true;
    else this.release = setTimeout(this.letGo, SETTLE);
  };

  private readonly letGo = () => {
    this.held = false;
    this.schedule();
  };

  private readonly onScroll = (event: Event) => {
    if (this.view.state.doc.childCount > MANY && event.target instanceof Node && event.target.contains(this.view.dom)) this.schedule();
  };

  private schedule(): void {
    if (!this.frame) this.frame = requestAnimationFrame(this.look);
  }

  private readonly look = () => {
    this.frame = 0;
    const { view } = this;
    if (!this.on || this.held || view.isDestroyed || view.composing || !view.dom.isConnected) return;
    this.follow();
    const now = talkKey.getState(view.state);
    const hover = this.under();
    if (now && hover !== now.hover) this.send({ hover });
  };

  /** The block of the page under the pointer, by where it starts. */
  private under(): number | null {
    const { view, pointer } = this;
    if (!pointer || !view.editable) return null;
    const box = view.dom.getBoundingClientRect();
    if (pointer.y < box.top || pointer.y > box.bottom || pointer.x < box.left - MARGIN || pointer.x > box.right + MARGIN) return null;
    return this.blockAt((box.left + box.right) / 2, pointer.y);
  }

  private blockAt(left: number, top: number): number | null {
    const hit = this.view.posAtCoords({ left, top });
    if (!hit) return null;
    const { doc } = this.view.state;
    const $pos = doc.resolve(hit.inside >= 0 ? hit.inside : hit.pos);
    const pos = $pos.depth > 0 ? $pos.before(1) : $pos.pos;
    return pos < doc.content.size ? pos : null;
  }

  /** On a very long page, gives the blocks in view and those around them their marks. */
  private follow(): void {
    const { view } = this;
    const { doc } = view.state;
    const near = talkKey.getState(view.state)?.near ?? null;
    if (doc.childCount <= MANY) return;
    const box = view.dom.getBoundingClientRect();
    const seen = (scrollerOf(view.dom) ?? document.documentElement).getBoundingClientRect();
    const middle = (box.left + box.right) / 2;
    const top = this.blockAt(middle, Math.max(box.top, seen.top) + 1) ?? 0;
    const bottom = this.blockAt(middle, Math.min(box.bottom, seen.bottom) - 1) ?? top;
    const $start = doc.resolve(0);
    const [first, last] = [doc.resolve(top).index(0), doc.resolve(bottom).index(0)];
    const from = (index: number) => $start.posAtIndex(Math.max(0, index), 0);
    const to = (index: number) => $start.posAtIndex(Math.min(doc.childCount, index), 0);
    if (near && near.from <= from(first - LEAST) && near.to >= to(last + LEAST)) return;
    this.send({ near: { from: from(first - AHEAD), to: to(last + AHEAD) } });
  }
}
