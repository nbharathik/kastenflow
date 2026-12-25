// What is folded on the page: toggles, and callouts that fold. Folding is view
// state only, so reading a note never changes it. The views that fold are kept
// here, so that keys and find can open the one at a place.

import type { Node } from "@milkdown/kit/prose/model";
import { Selection, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { glide } from "./glide";
import { titleIn } from "./titles";

/** The lines of a toggle or a callout that fold away: all but the title. */
const LINES = ":scope > .kasten-toggle-main > :not(.kasten-toggle-title), :scope > .kasten-callout-main > .kasten-callout-body > :not(.kasten-callout-title)";

/** One toggle or callout as its view folds it. */
export class Fold {
  private loading = false;

  private constructor(
    private node: Node,
    readonly editor: EditorView,
    readonly position: () => number | undefined,
    private expanded: boolean,
    private readonly draw: () => void,
  ) {}

  /** `open` is how the file says it starts; a block moved on the page keeps the fold it had. */
  static of(node: Node, editor: EditorView, position: () => number | undefined, open: boolean, draw: () => void): Fold {
    const fold = new Fold(node, editor, position, carried.get(node) ?? open, draw);
    folds.add(fold);
    return fold;
  }

  get isOpen(): boolean {
    return this.expanded;
  }

  /** False when the block is another one now, of the page just loaded: its view is drawn anew, as that file
   * says. One with the same header is the same block, changed from outside, and keeps its fold. */
  update(node: Node): boolean {
    const [was, now] = [titleIn(this.node), titleIn(node)];
    if (this.loading && !(node.sameMarkup(this.node) && (was ? now !== null && was.eq(now) : now === null))) return false;
    this.node = node;
    return true;
  }

  /** A page is being loaded, in the change made right after this. */
  load(): void {
    this.loading = true;
    queueMicrotask(() => (this.loading = false));
  }

  set(expanded: boolean): void {
    if (this.expanded === expanded) return;
    this.expanded = expanded;
    this.draw();
    if (!expanded) this.leaveBody();
  }

  /** Folds or unfolds this block and every one beside it, in the same list of blocks (Alt+click on the arrow). */
  flipBeside(): void {
    const pos = this.position();
    if (pos === undefined) return this.flip();
    const { doc } = this.editor.state;
    const open = !this.expanded;
    const here = doc.resolve(pos);
    const beside = [...folds].filter((fold) => {
      const at = fold === this || fold.editor !== this.editor ? undefined : fold.position();
      return at !== undefined && doc.resolve(at).sameParent(here);
    });
    for (const fold of beside) fold.set(open);
    this.flip();
  }

  /** Folded or unfolded by hand: what is below glides. Found by a search or a jump, a block opens at once (`set`), as the page scrolls to it. */
  flip(): void {
    const pos = this.position();
    const block = pos === undefined ? null : this.editor.nodeDOM(pos);
    const el = block instanceof HTMLElement ? block : null;
    glide(
      el,
      () => this.set(!this.expanded),
      () => (this.expanded && el ? [...el.querySelectorAll(LINES)] : []),
    );
  }

  /** Remembers the fold for a view of the same node drawn next; returns the node. */
  keep(): Node {
    carried.set(this.node, this.expanded);
    return this.node;
  }

  destroy(): void {
    folds.delete(this);
  }

  /** A caret in lines that are now folded away goes to the end of the title. */
  private leaveBody(): void {
    const pos = this.position();
    if (pos === undefined) return;
    const { selection, doc, tr } = this.editor.state;
    const body = pos + 1 + (titleIn(this.node)?.nodeSize ?? 0);
    const end = pos + this.node.nodeSize;
    if (selection.to <= body || selection.from >= end || (selection.from <= pos && selection.to >= end)) return;
    const title = titleIn(this.node);
    this.editor.dispatch(tr.setSelection(title ? TextSelection.create(doc, pos + 2 + title.content.size) : Selection.near(doc.resolve(end))));
  }
}

const folds = new Set<Fold>();
/** Folds kept for blocks drawn anew by a move, by node: a moved block is the same node. */
const carried = new WeakMap<Node, boolean>();

/** Keeps the folds of `editor`'s blocks from `from` to `to` for the redraw that moving them makes. */
export function carryFolds(editor: EditorView, from: number, to: number): void {
  const kept: Node[] = [];
  for (const fold of folds) {
    const pos = fold.position();
    if (fold.editor === editor && pos !== undefined && pos >= from && pos < to) kept.push(fold.keep());
  }
  // Only for the redraw that follows at once.
  queueMicrotask(() => kept.forEach((node) => carried.delete(node)));
}

/** A page is about to be loaded into `editor`. An editor redraws only what differs, and folds are not in the text. */
export function loadFolds(editor: EditorView): void {
  for (const fold of folds) if (fold.editor === editor) fold.load();
}

/** The fold at `pos`. Positions are per editor: two panes can show toggles at the same one. */
export function foldAt(pos: number, editor?: EditorView): Fold | null {
  for (const fold of folds) if (fold.position() === pos && (!editor || fold.editor === editor)) return fold;
  return null;
}

/** Folds or unfolds the block at `pos` of `editor`; false if none is shown there. */
export function flipToggleAt(pos: number, editor: EditorView): boolean {
  const fold = foldAt(pos, editor);
  fold?.flip();
  return fold !== null;
}

/** Opens the block at `pos` (of `editor`, when given) if it is closed, as
 * find does for a match inside it; true when one was opened. */
export function openToggleAt(pos: number, editor?: EditorView): boolean {
  const fold = foldAt(pos, editor);
  if (!fold || fold.isOpen) return false;
  fold.set(true);
  return true;
}
