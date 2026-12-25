// What is drawn for a talk's comments. On every page the comments themselves
// are hidden. While the page is a talk, a small mark stands beside each block
// that is said, and beside a block that is shown while the pointer or the
// caret is on it. An edit is looked at only where it was made: the rest moves
// along, so a page without comments pays nothing and typing in a long talk
// stays quick. On a very long page only the marks near what is in view are
// there, as ProseMirror weighs every block against every one of them.

import type { Node } from "@milkdown/kit/prose/model";
import type { EditorState, Transaction } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet } from "@milkdown/kit/prose/view";

import { changedBlocks, type Span } from "../changed-span";
import { MANY, talkKey, type TalkMeta, type TalkState } from "./key";
import { markOf } from "./mark";
import { canChange, isBlankLine, isSaid, isTalkComment, type Rule } from "./model";

type What = "comment" | "mark" | "passing";
const spec = (what: What) => ({ talk: what });
const only = (what: What) => (found: Record<string, unknown>) => found.talk === what;

/** What the blocks from number `start` up to `end` are drawn with, apart from the passing marks. */
function drawnFor(doc: Node, start: number, end: number, rule: Rule | null, near: Span | null): Decoration[] {
  const found: Decoration[] = [];
  const all = doc.childCount <= MANY;
  let pos = start < end ? doc.resolve(0).posAtIndex(start, 0) : 0;
  for (let i = start; i < end; i++) {
    const node = doc.child(i);
    if (isTalkComment(node)) found.push(Decoration.node(pos, pos + node.nodeSize, { class: "kasten-talk-comment", "aria-hidden": "true" }, spec("comment")));
    else if (rule && (all || (near && pos >= near.from && pos <= near.to)) && canChange(node) && isSaid(doc, i, rule)) found.push(markOf(pos, true, spec("mark")));
    pos += node.nodeSize;
  }
  return found;
}

/** The set after an edit: moved along, and read again from the blocks it touched to the block below them, which a comment there counts for. */
function afterEdit(prev: DecorationSet, tr: Transaction, rule: Rule | null, near: Span | null): DecorationSet {
  const { doc } = tr;
  const span = changedBlocks(tr);
  if (!span) return prev;
  const start = doc.resolve(span.from).index(0);
  let end = doc.resolve(span.to).index(0);
  while (end < doc.childCount) {
    const node = doc.child(end++);
    if (!isTalkComment(node) && !isBlankLine(node)) break;
  }
  const fresh = drawnFor(doc, start, end, rule, near);
  if (prev === DecorationSet.empty && fresh.length === 0) return prev;
  const moved = prev.map(tr.mapping, doc);
  const last = end > start ? doc.resolve(0).posAtIndex(end - 1, 0) : span.to;
  // A mark stands where its block starts, a comment's hiding from there on.
  const stale = moved.find(span.from, last, (d) => d.talk !== "passing").filter((d) => d.from >= span.from && d.from <= last);
  // Typing that changes no verdict leaves everything as it is.
  if (stale.length === fresh.length && stale.every((d, i) => same(d, fresh[i]!))) return moved;
  return moved.remove(stale).add(doc, fresh);
}

const same = (a: Decoration, b: Decoration) => a.from === b.from && a.to === b.to && (a.spec as { talk?: What }).talk === (b.spec as { talk?: What }).talk;

/** The marks of what is shown, for the block with the caret and the one under the pointer. */
function passing(set: DecorationSet, state: EditorState, rule: Rule | null, hover: number | null): DecorationSet {
  const old = set === DecorationSet.empty ? [] : set.find(undefined, undefined, only("passing"));
  const wanted: Decoration[] = [];
  if (rule) {
    const { doc, selection } = state;
    const places = new Map<number, string>();
    if (selection.$from.depth > 0) places.set(selection.$from.before(1), "caret");
    if (hover !== null && hover < doc.content.size) places.set(hover, "pointer");
    for (const [pos, why] of places) {
      const $pos = doc.resolve(pos);
      const node = $pos.depth === 0 ? $pos.nodeAfter : null;
      if (node && canChange(node) && !isSaid(doc, $pos.index(), rule)) wanted.push(markOf(pos, false, { ...spec("passing"), why }));
    }
  }
  const why = (d: Decoration) => (d.spec as { why?: string }).why;
  if (old.length === wanted.length && old.every((d) => wanted.some((w) => w.from === d.from && why(w) === why(d)))) return set;
  return set.remove(old).add(state.doc, wanted);
}

/** Every comment, and with a rule every mark, read from the whole page. */
export const drawAll = (doc: Node, rule: Rule | null, near: Span | null): DecorationSet => {
  const found = drawnFor(doc, 0, doc.childCount, rule, near);
  return found.length === 0 ? DecorationSet.empty : DecorationSet.create(doc, found);
};

/** The state after `tr`; `state` is the editor's after it. */
export function nextTalk(prev: TalkState, tr: Transaction, state: EditorState): TalkState {
  const meta = tr.getMeta(talkKey) as TalkMeta | undefined;
  if (!tr.docChanged && !meta && (!prev.rule || !tr.selectionSet)) return prev;
  const rule = meta && "talk" in meta ? meta.talk : prev.rule;
  const aside = meta && "aside" in meta ? meta.aside : tr.docChanged ? null : prev.aside;
  let { hover, near } = prev;
  if (tr.docChanged) {
    const at = hover === null ? null : tr.mapping.mapResult(hover, 1);
    hover = at && !at.deleted ? at.pos : null;
    near = near && { from: tr.mapping.map(near.from, -1), to: tr.mapping.map(near.to, 1) };
  }
  if (meta && "hover" in meta) hover = meta.hover;
  if (meta && "near" in meta) near = meta.near;
  if (rule === null) hover = near = null;
  // Read whole when the talk starts or ends, on scrolling a very long page, and where a page stops or starts to be one.
  const whole = rule !== prev.rule || (meta && "near" in meta) || (rule !== null && tr.docChanged && tr.doc.childCount > MANY !== tr.before.childCount > MANY);
  let drawn = whole ? drawAll(tr.doc, rule, near) : tr.docChanged ? afterEdit(prev.drawn, tr, rule, near) : prev.drawn;
  drawn = passing(drawn, state, rule, hover);
  if (rule === prev.rule && drawn === prev.drawn && hover === prev.hover && near === prev.near && aside === prev.aside) return prev;
  return { rule, drawn, hover, near, aside };
}

/** Whether the page holds any of the comments. */
export const hasComments = (state: EditorState): boolean => {
  const drawn = talkKey.getState(state)?.drawn;
  return drawn !== undefined && drawn !== DecorationSet.empty && drawn.find(undefined, undefined, only("comment")).length > 0;
};
