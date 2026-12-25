// The keys that reach over a hidden comment. Backspace at the start of the
// block below one, and Delete at the end of the block above, take a `say` or
// `show` away first and then do what they do, so that nothing that is not seen
// is ever joined to someone's words. A `look` belongs to its heading: it is set
// aside while the key works, and put back. So is what Enter would part from
// its block.

import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { say } from "../../../../lib/say";
import { BlockRangeSelection, pickedBlocks, selectBlocks } from "../menus/block-range";
import { composing } from "../ui/ime";
import { GOES_ON } from "../undo-steps";
import { flipPicked } from "./flip";
import { talkKey, type Aside, type TalkMeta } from "./key";
import { isLook, isSide, isTalkComment, posOf } from "./model";
import { ridersOf } from "./riders";
import { hasComments } from "./state";

/** Takes the comments numbered `first` up to `end` out, keeping those that go back. */
function lift(state: EditorState, first: number, end: number, aside: Omit<Aside, "nodes"> | null, keeps: (node: Node) => boolean): Transaction {
  const { doc } = state;
  const nodes = Array.from({ length: end - first }, (_, i) => doc.child(first + i)).filter(keeps);
  const tr = state.tr.delete(posOf(doc, first), posOf(doc, end));
  const kept: Aside | null = aside && nodes.length > 0 ? { ...aside, at: tr.mapping.map(aside.at, aside.put === "after" ? -1 : 1), nodes } : null;
  return tr.setMeta(talkKey, { aside: kept } satisfies TalkMeta).setMeta(GOES_ON, true);
}

/** Lifts what stands between two blocks, before a key joins them: a look goes back after the heading above, or to the top. */
function liftBetween(state: EditorState, first: number, end: number): Transaction {
  const { doc } = state;
  if (first === 0) return lift(state, first, end, { at: 0, put: "top" }, isLook);
  return lift(state, first, end, doc.child(first - 1).type.name === "heading" ? { at: posOf(doc, first - 1) + 1, put: "after" } : null, isLook);
}

/** Where the caret stands: at the start of a block of the page, at the end of one, with all blocks it is in. */
function edges(state: EditorState): { index: number; start: boolean; end: boolean } | null {
  const { $from, empty } = state.selection;
  if (!empty || !(state.selection instanceof TextSelection) || $from.depth === 0) return null;
  let end = $from.parentOffset === $from.parent.content.size;
  for (let depth = $from.depth; depth > 0; depth--) {
    // Nothing joins out of a cell or a column.
    if ($from.node(depth).type.spec.isolating) return null;
    if (depth > 1 && $from.index(depth - 1) < $from.node(depth - 1).childCount - 1) end = false;
  }
  return { index: $from.index(0), start: $from.depth === 1 && $from.parentOffset === 0, end };
}

/** What to do first, so that `key` can then do what it always does. "nothing" when there is nothing for it to do. */
export function before(state: EditorState, key: string): Transaction | "nothing" | null {
  const { doc, selection } = state;
  if (key === "Backspace" || key === "Delete") {
    // Blocks picked whole go with their comments.
    const picked = pickedBlocks(selection);
    if (picked) return widened(state);
  }
  const at = edges(state);
  if (!at) return null;
  const heading = doc.child(at.index).type.name === "heading";
  if (key === "Backspace") {
    // A heading becomes text first, and stays where it is.
    if (!at.start || heading) return null;
    let first = at.index;
    while (first > 0 && isTalkComment(doc.child(first - 1))) first--;
    return first === at.index ? null : liftBetween(state, first, at.index);
  }
  let end = at.index + 1;
  while (end < doc.childCount && isTalkComment(doc.child(end))) end++;
  if (key === "Delete") {
    if (!at.end || end === at.index + 1) return null;
    return end === doc.childCount ? "nothing" : liftBetween(state, at.index + 1, end);
  }
  if (key !== "Enter") return null;
  if (at.end && heading && end > at.index + 1 && isLook(doc.child(at.index + 1))) {
    let looks = at.index + 1;
    while (looks < end && isLook(doc.child(looks))) looks++;
    return lift(state, at.index + 1, looks, { at: posOf(doc, at.index) + 1, put: "after" }, () => true);
  }
  if (at.start && selection.$from.parent.content.size > 0) {
    let first = at.index;
    while (first > 0 && isSide(doc.child(first - 1))) first--;
    // The empty line comes above the comment, which stays with the words.
    if (first < at.index) return lift(state, first, at.index, { at: selection.from, put: "before" }, () => true);
  }
  return null;
}

/** The blocks picked, together with their comments; null when they have none, or are picked already. */
export function widened(state: EditorState): Transaction | null {
  const picked = pickedBlocks(state.selection);
  if (!picked || (state.selection instanceof NodeSelection && state.selection.node.isInline)) return null;
  const own = ridersOf(state.doc, picked.from, picked.to);
  if (own.from === picked.from && own.to === picked.to) return null;
  const selection = selectBlocks(state.doc, own.from, own.to);
  return selection instanceof BlockRangeSelection ? state.tr.setSelection(selection).setMeta(talkKey, { keep: true } satisfies TalkMeta) : null;
}

/** Puts what was set aside back beside its block. */
export function putBack(state: EditorState, aside: Aside, map: (pos: number, assoc: number) => number): Transaction | null {
  const { doc } = state;
  if (aside.put === "top") return state.tr.insert(0, aside.nodes);
  const $at = doc.resolve(map(aside.at, aside.put === "after" ? -1 : 1));
  if ($at.depth === 0) return null;
  return state.tr.insert(aside.put === "after" ? $at.after(1) : $at.before(1), aside.nodes);
}

/** Ctrl+Shift+M, by the key itself: with Shift some keyboards type another letter's sign. */
const isTalkKey = (event: KeyboardEvent) => (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() === "m";

export function onKey(view: EditorView, event: KeyboardEvent): boolean {
  if (composing(event) || !view.editable) return false;
  if (isTalkKey(event)) {
    const said = flipPicked(view);
    if (said === null) return false;
    event.preventDefault();
    say(said ? "Said, not shown" : "On the slide");
    return true;
  }
  const { key } = event;
  if (key !== "Backspace" && key !== "Delete" && key !== "Enter") return false;
  if ((key === "Enter" && (event.ctrlKey || event.metaKey || event.altKey)) || !hasComments(view.state)) return false;
  const first = before(view.state, key);
  if (first === "nothing") {
    event.preventDefault();
    return true;
  }
  if (!first) return false;
  view.dispatch(first);
  // A key that changed nothing after all: what was set aside goes back.
  if (talkKey.getState(view.state)?.aside) {
    setTimeout(() => {
      if (!view.isDestroyed && talkKey.getState(view.state)?.aside) view.dispatch(view.state.tr);
    });
  }
  return false;
}
