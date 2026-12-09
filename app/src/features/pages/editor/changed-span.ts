// Where a transaction changed the document, in the new document's positions,
// widened to whole top-level blocks. A plugin that decorates the page keeps its
// old marks (moved along by `map`) and looks again only inside this span,
// instead of walking the whole page on every keystroke.

import type { Node } from "@milkdown/kit/prose/model";
import type { Transaction } from "@milkdown/kit/prose/state";

export interface Span {
  from: number;
  to: number;
}

/** The stretch of `tr.doc` that the transaction touched (`null` when it changed nothing), as whole top-level blocks. */
export function changedBlocks(tr: Transaction): Span | null {
  if (!tr.docChanged) return null;
  let from = Infinity;
  let to = -Infinity;
  let all = false;
  tr.steps.forEach((step, i) => {
    const rest = tr.mapping.slice(i + 1);
    const note = (a: number, b: number) => {
      from = Math.min(from, rest.map(a, -1));
      to = Math.max(to, rest.map(b, 1));
    };
    let any = false;
    step.getMap().forEach((_oldFrom, _oldTo, newFrom, newTo) => {
      any = true;
      note(newFrom, newTo);
    });
    if (any) return;
    // A step that moves nothing (a mark, an attribute) carries its own range.
    const own = step as { from?: unknown; to?: unknown; pos?: unknown };
    if (typeof own.from === "number" && typeof own.to === "number") note(own.from, own.to);
    else if (typeof own.pos === "number") note(own.pos, own.pos + 1);
    else all = true;
  });
  const doc = tr.doc;
  if (all || from > to) return { from: 0, to: doc.content.size };
  return widen(doc, from, to);
}

/** `from` and `to` widened to the edges of the top-level blocks they fall in. */
export function widen(doc: Node, from: number, to: number): Span {
  const size = doc.content.size;
  const a = Math.max(0, Math.min(from, size));
  const b = Math.max(a, Math.min(to, size));
  const $a = doc.resolve(a);
  const $b = doc.resolve(b);
  return { from: $a.depth === 0 ? a : $a.before(1), to: $b.depth === 0 ? b : $b.after(1) };
}
