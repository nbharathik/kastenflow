// The numbers of a numbered list: its items count up from the list's own
// start, and an item that came from another list takes the new one's kind.
// Milkdown's plugin for this reads the whole page after every key; this one
// makes the same changes, and looks only at the blocks that were edited.

import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

import { changedBlocks, insideOneBlock, widen, type Span } from "../changed-span";

/** The blocks whose lists are still to be looked at. */
interface Due {
  span: Span | null;
  /** Looked at since: set in place, as a look that changes nothing makes no new state. */
  done: boolean;
}

const key = new PluginKey<Due>("KASTEN_LIST_ORDER");

/** What is to be looked at after `tr`: what still was, and the blocks it changed. Words typed in an item change no number. */
function dueAfter(due: Due, tr: Transaction): Due {
  if (!tr.docChanged) return due;
  const own = insideOneBlock(tr) ? null : changedBlocks(tr);
  if (due.done || !due.span) return { span: own, done: false };
  const [from, to] = [tr.mapping.map(due.span.from, -1), tr.mapping.map(due.span.to, 1)];
  return { span: widen(tr.doc, Math.min(from, own?.from ?? from), Math.max(to, own?.to ?? to)), done: false };
}

/** What puts the lists between `from` and `to` in order, or null when they are. */
export function ordered(state: EditorState, { from, to }: Span): Transaction | null {
  const { bullet_list: bullets, ordered_list: numbers, list_item: listItem } = state.schema.nodes;
  if (!bullets || !numbers || !listItem) return null;
  const { tr } = state;
  const number = (item: Node, pos: number, label: string) => {
    if (item.attrs.listType !== "ordered" || item.attrs.label !== label) tr.setNodeMarkup(pos, undefined, { ...item.attrs, listType: "ordered", label });
  };
  state.doc.nodesBetween(from, to, (node, pos, parent, index) => {
    if (node.type === bullets) {
      // Items of a numbered list that were left without it: the list is one again.
      const first = node.maybeChild(0);
      if (first?.type !== listItem || first.attrs.listType !== "ordered") return true;
      tr.setNodeMarkup(pos, numbers, { spread: true });
      node.forEach((item, offset, at) => {
        if (item.type === listItem) number(item, pos + 1 + offset, `${at + 1}.`);
      });
    } else if (node.type === listItem && parent?.type === numbers) number(node, pos, `${index + Number(parent.attrs.order ?? 1)}.`);
    return !node.isTextblock;
  });
  return tr.docChanged ? tr.setMeta("addToHistory", false) : null;
}

export const orderPlugin = () =>
  new Plugin<Due>({
    key,
    state: {
      init: (_config, state) => ({ span: { from: 0, to: state.doc.content.size }, done: false }),
      apply: (tr, due) => dueAfter(due, tr),
    },
    appendTransaction(trs, _before, state) {
      const due = key.getState(state);
      if (!due?.span || due.done) return null;
      // A page being opened, a paste and what is not to be undone are left as they came, and looked at with the next edit.
      if (trs.some((tr) => tr.getMeta("addToHistory") === false || !tr.isGeneric)) return null;
      due.done = true;
      return ordered(state, due.span);
    },
  });

export const listOrder = $prose(orderPlugin);
