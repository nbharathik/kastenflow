// What has just come into an open page from elsewhere: its words fade in and
// its blocks are marked for the soft edge that says who wrote them, for about
// a second. Only drawn: the document has none of it.

import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

/** How long the edge stays; its fade is part of it (live.css). */
export const FRESH_MS = 1_400;
/** One block follows the other this much later, so that a change is read from the top down. */
const STEP_MS = 45;
/** More blocks than this come together. */
const ONE_BY_ONE = 20;

const key = new PluginKey<DecorationSet>("KASTEN_FRESH_WORDS");

interface Fresh {
  ranges: readonly { from: number; to: number }[];
}

function draw(doc: Node, { ranges }: Fresh): DecorationSet {
  const out: Decoration[] = [];
  const blocks: { node: Node; pos: number }[] = [];
  doc.forEach((node, pos) => {
    if (ranges.some(({ from, to }) => from < pos + node.nodeSize && to > pos)) blocks.push({ node, pos });
  });
  blocks.forEach(({ node, pos }, i) => {
    const late = `--live-late: ${blocks.length > ONE_BY_ONE ? 0 : i * STEP_MS}ms`;
    const end = pos + node.nodeSize;
    const whole = ranges.some(({ from, to }) => from <= pos && to >= end);
    out.push(Decoration.node(pos, end, { class: whole ? "kasten-live-block is-new" : "kasten-live-block", style: late }));
    if (whole) return;
    for (const { from, to } of ranges) if (from < end && to > pos) out.push(Decoration.inline(Math.max(from, pos + 1), Math.min(to, end - 1), { class: "kasten-live-words", style: late }));
  });
  return DecorationSet.create(doc, out);
}

export const freshWords = $prose(
  () =>
    new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, now) {
          const fresh = tr.getMeta(key) as Fresh | null | undefined;
          if (fresh !== undefined) return fresh ? draw(tr.doc, fresh) : DecorationSet.empty;
          return tr.docChanged && now !== DecorationSet.empty ? now.map(tr.mapping, tr.doc) : now;
        },
      },
      props: { decorations: (state) => key.getState(state) },
    }),
);

/** Shows these stretches as just come in; null takes that away. */
export function showFresh(view: EditorView, fresh: Fresh | null): void {
  view.dispatch(view.state.tr.setMeta(key, fresh).setMeta("addToHistory", false));
}
