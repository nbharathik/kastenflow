// One Ctrl+Z takes back one thing. The history joins changes made within half
// a second of each other, which is right for letters but not for a block turned
// into another, a paste or a tick: those stand alone. Enter starts a new step
// too, and the words typed after it go with it, so undo goes back line by line.

import { editorStateOptionsCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { closeHistory, isHistoryTransaction } from "@milkdown/kit/prose/history";
import { Plugin, PluginKey, type Transaction } from "@milkdown/kit/prose/state";
import { ReplaceStep } from "@milkdown/kit/prose/transform";

type Kind = "typing" | "break" | "deed";

/** What a change is: letters typed or deleted in a line, a line broken with Enter, or anything else. */
function kindOf(tr: Transaction): Kind {
  if (tr.getMeta("composition") !== undefined) return "typing";
  if (tr.getMeta("uiEvent") === "paste" || tr.getMeta("uiEvent") === "drop" || tr.getMeta("paste")) return "deed";
  for (const [i, step] of tr.steps.entries()) {
    if (!(step instanceof ReplaceStep)) return "deed";
    const { from, to, slice } = step;
    const doc = tr.docs[i]!;
    if (slice.openStart > 0 && slice.openStart === slice.openEnd && from === to && slice.content.textBetween(0, slice.content.size) === "") return "break";
    if (slice.openStart > 0 || slice.openEnd > 0 || !slice.content.content.every((n) => n.isText) || !doc.resolve(from).sameParent(doc.resolve(to)) || !doc.resolve(from).parent.isTextblock) return "deed";
  }
  return "typing";
}

const counts = (tr: Transaction) => tr.docChanged && tr.getMeta("addToHistory") !== false && !isHistoryTransaction(tr) && !tr.getMeta("appendedTransaction");

/** On a change that a key makes before its own, the two being one thing done: the next change goes in the same step. */
export const GOES_ON = "kasten-goes-on";

const key = new PluginKey<boolean | Transaction>("KASTEN_UNDO_STEPS");

const JOINS = "KASTEN_JOINS_LAST";

/** Marks a change as part of the step before it: one of many quick changes of one thing. */
export const joinsLast = (tr: Transaction): Transaction => tr.setMeta(JOINS, true);

/**
 * Its state is worked out before the history's (it stands first among the
 * plugins), and in doing so it tells the history where a step begins: only by
 * then is it known whether a change is the person's or follows from one.
 */
const undoSteps = () =>
  new Plugin<boolean | Transaction>({
    key,
    // Whether the last change stands alone, so that the next begins a step of its own; or the change that the next one goes on with.
    state: {
      init: () => false,
      apply(tr, alone) {
        // A change that joins the last one begins no step, so it is no other change to this than one that is not kept.
        if (!counts(tr) || tr.getMeta(JOINS)) return tr.docChanged && typeof alone !== "boolean" ? true : alone;
        const kind = kindOf(tr);
        if (tr.getMeta(GOES_ON)) {
          closeHistory(tr);
          return tr;
        }
        if (typeof alone !== "boolean") {
          // To the history it follows from the change before it.
          tr.setMeta("appendedTransaction", alone);
          return kind === "deed";
        }
        if (alone || kind !== "typing") closeHistory(tr);
        return kind === "deed";
      },
    },
  });

/** Call from `editor.config`. */
export function configureUndoSteps(ctx: Ctx): void {
  ctx.update(editorStateOptionsCtx, (prev) => (options) => {
    const next = prev(options);
    return { ...next, plugins: [undoSteps(), ...(next.plugins ?? [])] };
  });
}
