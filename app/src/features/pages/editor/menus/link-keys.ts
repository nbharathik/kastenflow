// Ctrl+K and the bar's Link button on picked words. Words that are a link
// already open its address to be changed; the kit's own command took the link
// away without a word. An address left empty takes the link away, and never
// writes a link that goes nowhere.

import { linkTooltipAPI } from "@milkdown/kit/component/link-tooltip";
import { editorViewCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import type { Mark, MarkType, Node } from "@milkdown/kit/prose/model";
import { NodeSelection, Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

interface LinkAt {
  mark: Mark;
  from: number;
  to: number;
}

/** The first link in the words from `from` to `to`, all of it, also where only a part is picked. */
function linkIn(doc: Node, from: number, to: number, type: MarkType): LinkAt | null {
  let found: LinkAt | null = null;
  doc.nodesBetween(from, to, (block, pos) => {
    if (found) return false;
    if (!block.isTextblock) return true;
    let run: LinkAt | null = null;
    block.forEach((child, offset) => {
      const start = pos + 1 + offset;
      const mark = type.isInSet(child.marks);
      if (mark && run?.mark.eq(mark)) run.to = start + child.nodeSize;
      else run = mark ? { mark, from: start, to: start + child.nodeSize } : null;
      if (!found && run && run.from < to && run.to > from) found = run;
    });
    return false;
  });
  return found;
}

/** Asks for the address of the picked words, or shows the one they have. False when no words are picked. */
export function linkPicked(ctx: Ctx): boolean {
  const { state } = ctx.get(editorViewCtx);
  const { selection, doc, schema } = state;
  const type = schema.marks.link;
  if (!type || selection.empty || selection instanceof NodeSelection) return false;
  const { from, to } = selection;
  const link = linkIn(doc, from, to, type);
  const field = ctx.get(linkTooltipAPI.key);
  if (link) field.editLink(link.mark, link.from, link.to);
  else field.addLink(from, to);
  return true;
}

/** Enter in the field for the address, with nothing in it. */
export const emptyLinkField = $prose(
  (ctx) =>
    new Plugin({
      key: new PluginKey("KASTEN_EMPTY_LINK_FIELD"),
      view: (view) => {
        const onKey = (event: KeyboardEvent) => {
          const field = event.target;
          if (event.key !== "Enter" || event.isComposing || !(field instanceof HTMLInputElement) || field.value.trim()) return;
          if (!field.closest(".milkdown-link-edit") || !view.dom.parentElement?.contains(field)) return;
          event.preventDefault();
          event.stopPropagation();
          // The link's words are what is picked while its field is open.
          const { from, to } = view.state.selection;
          ctx.get(linkTooltipAPI.key).removeLink(from, to);
        };
        document.addEventListener("keydown", onKey, true);
        return { destroy: () => document.removeEventListener("keydown", onKey, true) };
      },
    }),
);
