// Where an embed goes while its whiteboard or database is made. The spot
// moves with the edits made around it meanwhile, so the embed lands where it
// was asked for, and shows a quiet note until then.

import { Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { isLoneLink } from "./block-walk";

type Action = { add: { id: object; pos: number; label: string } } | { remove: object };

const key = new PluginKey<DecorationSet>("KASTEN_EMBED_SPOT");

/** Marks `pos`, showing `label` there (nothing for an empty one); returns what finds the spot again. */
export function markSpot(view: EditorView, pos: number, label: string): object {
  const id = {};
  view.dispatch(view.state.tr.setMeta(key, { add: { id, pos, label } } satisfies Action));
  return id;
}

/** Where the spot is now, taking its mark away: -1 when the text around it
 * was deleted, or the page has closed. */
export function takeSpot(view: EditorView, id: object): number {
  if (view.isDestroyed) return -1;
  const pos = key.getState(view.state)?.find(undefined, undefined, (spec) => spec.id === id)[0]?.from ?? -1;
  view.dispatch(view.state.tr.setMeta(key, { remove: id } satisfies Action));
  return pos;
}

function note(label: string): HTMLElement {
  const el = document.createElement("span");
  el.className = "kasten-saving";
  el.textContent = label;
  el.hidden = label === "";
  return el;
}

/** Puts `![[board]]` (or a page's `![[Title]]`) at `pos`: in its paragraph when that is empty, else as
 * a paragraph after it, with an empty one to go on writing in after, where
 * the caret goes unless `caret` is false. With an embed or a page right below,
 * it stays on the line of this one, as there is none to be seen before those. */
export function placeEmbed(view: EditorView, pos: number, board: string, caret = true, tr = view.state.tr): void {
  const { state } = view;
  const link = state.schema.nodes.wiki_link?.create({ value: board, embed: true });
  const paragraph = state.schema.nodes.paragraph;
  if (!link || !paragraph) return;
  const $pos = tr.doc.resolve(pos);
  let end: number;
  if ($pos.parent.type === paragraph && $pos.parent.content.size === 0) {
    tr.insert(pos, link);
    end = $pos.after() + 1;
  } else {
    const after = $pos.depth > 0 ? $pos.after() : pos;
    tr.insert(after, paragraph.create(null, link));
    end = after + link.nodeSize + 2;
  }
  if (end >= tr.doc.content.size || tr.doc.resolve(end).nodeAfter?.type !== paragraph) tr.insert(Math.min(end, tr.doc.content.size), paragraph.create());
  if (!caret) return view.dispatch(tr);
  const below = tr.doc.resolve(end).nodeAfter;
  tr.setSelection(below && isLoneLink(below) ? TextSelection.create(tr.doc, end - 1) : TextSelection.near(tr.doc.resolve(Math.min(end + 1, tr.doc.content.size))));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

export const embedSpots = $prose(
  () =>
    new Plugin<DecorationSet>({
      key,
      state: {
        init: () => DecorationSet.empty,
        apply(tr, set) {
          const next = set.map(tr.mapping, tr.doc);
          const action = tr.getMeta(key) as Action | undefined;
          if (action && "add" in action) {
            const { id, pos, label } = action.add;
            return next.add(tr.doc, [Decoration.widget(pos, () => note(label), { id })]);
          }
          if (action && "remove" in action) return next.remove(next.find(undefined, undefined, (spec) => spec.id === action.remove));
          return next;
        },
      },
      props: { decorations: (state) => key.getState(state) },
    }),
);
