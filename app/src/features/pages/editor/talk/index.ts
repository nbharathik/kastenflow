// A page as a talk: the comments that keep what a person chose for its slides
// are hidden, go with their blocks, and beside each block that is said stands
// a small mark. One list for the editor to `.use`, before the keymap, so that
// a key never joins a hidden comment to someone's words.

import "./talk.css";

import { Slice } from "@milkdown/kit/prose/model";
import { Plugin, Selection } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

import { pickedBlocks } from "../menus/block-range";
import { shownSelection } from "./caret";
import { EMPTY, talkKey, type TalkMeta, type TalkState } from "./key";
import { onKey, putBack, widened } from "./keys";
import { isTalkComment } from "./model";
import { ridersOf } from "./riders";
import { drawAll, hasComments, nextTalk } from "./state";
import { TalkView } from "./view";

const keeps = (meta: unknown) => typeof meta === "object" && meta !== null && "keep" in (meta as TalkMeta);

export const talk = $prose(
  () =>
    new Plugin<TalkState>({
      key: talkKey,
      state: {
        init: (_config, state) => ({ ...EMPTY, drawn: drawAll(state.doc, null, null) }),
        apply: (tr, prev, _old, state) => nextTalk(prev, tr, state),
      },
      props: {
        decorations: (state) => talkKey.getState(state)?.drawn,
        handleDOMEvents: {
          keydown: onKey,
          // What is cut goes with its comments; a copy takes them below.
          cut: (view) => {
            const wide = view.editable && hasComments(view.state) ? widened(view.state) : null;
            if (wide) view.dispatch(wide);
            return false;
          },
        },
        transformCopied: (slice, view) => {
          const { selection, doc } = view.state;
          const picked = pickedBlocks(selection);
          if (!picked || slice.openStart > 0 || slice.openEnd > 0) return slice;
          const { before, after } = ridersOf(doc, picked.from, picked.to);
          return before.size + after.size === 0 ? slice : new Slice(before.append(slice.content).append(after), 0, 0);
        },
      },
      appendTransaction(trs, old, state) {
        const aside = talkKey.getState(old)?.aside;
        if (aside && !trs.some((tr) => (tr.getMeta(talkKey) as TalkMeta | undefined) && "aside" in (tr.getMeta(talkKey) as TalkMeta))) {
          return putBack(state, aside, (pos, assoc) => trs.reduce((at, tr) => tr.mapping.map(at, assoc), pos));
        }
        if (!hasComments(state)) return null;
        // A page of comments alone has nowhere to write: an empty line, which is not in the file, gives it a place.
        const { doc } = state;
        let words = false;
        for (let i = 0; i < doc.childCount && !words; i++) words = !isTalkComment(doc.child(i));
        if (!words) {
          const tr = state.tr.insert(doc.content.size, state.schema.nodes.paragraph!.create());
          return tr.setSelection(Selection.atEnd(tr.doc)).setMeta("addToHistory", false);
        }
        if (trs.some((tr) => keeps(tr.getMeta(talkKey)))) return null;
        const shown = shownSelection(trs, old, state);
        return shown && !shown.eq(state.selection) ? state.tr.setSelection(shown).setMeta("addToHistory", false) : null;
      },
      view: (view) => new TalkView(view),
    }),
);
