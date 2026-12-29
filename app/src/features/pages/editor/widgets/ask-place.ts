// "/ask for a block": where the box to ask in stands, below the block the
// caret is in, until a block is taken or the box is closed. It is drawn by the
// window (LinkProvider.mountAskBlock); nothing here changes the page before.

import { serializerCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { Plugin, PluginKey, TextSelection } from "@milkdown/kit/prose/state";
import { Decoration, DecorationSet, type EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { blockEnd } from "../ai/ai";
import { linksOf } from "../links";
import { insertWidget } from "./insert";

interface Asking {
  /** The caret when it was opened, moved along with changes. */
  at: number;
  host: HTMLElement;
}

const key = new PluginKey<Asking | null>("KASTEN_ASK_BLOCK");

/** The page on each side of the caret that the model is told of. */
const AROUND = 2000;

/** Opens the box at the caret; false where a model cannot be asked. */
export function askForBlock(view: EditorView, ctx: Ctx): boolean {
  const links = linksOf(ctx);
  if (!links.mountAskBlock || !view.editable) return false;
  close(view);
  const at = view.state.selection.from;
  const { doc } = view.state;
  const host = document.createElement("div");
  host.className = "kasten-ask-block";
  host.contentEditable = "false";
  view.dispatch(view.state.tr.setMeta(key, { at, host } satisfies Asking));
  const end = doc.content.size;
  const leave = () => {
    if (view.isDestroyed) return;
    close(view);
    view.focus();
  };
  unmounts.set(
    host,
    links.mountAskBlock(host, {
      before: doc.textBetween(Math.max(0, at - AROUND), at, "\n\n", " "),
      after: doc.textBetween(at, Math.min(end, at + AROUND), "\n\n", " "),
      body: () => (view.isDestroyed ? "" : ctx.get(serializerCtx)(view.state.doc)),
      take: (source) => {
        const open = view.isDestroyed ? null : key.getState(view.state);
        if (!open) return;
        close(view);
        const { doc: now } = view.state;
        view.dispatch(view.state.tr.setSelection(TextSelection.near(now.resolve(Math.min(open.at, now.content.size)))));
        insertWidget(source)(view.state, view.dispatch, view);
        view.focus();
      },
      close: leave,
    }),
  );
  return true;
}

const unmounts = new WeakMap<HTMLElement, () => void>();

/** Takes what was drawn away a moment later: it may be React's own update that closes it. */
function unmount(host: HTMLElement): void {
  const done = unmounts.get(host);
  unmounts.delete(host);
  if (done) queueMicrotask(done);
}

function close(view: EditorView): void {
  const open = key.getState(view.state);
  if (!open) return;
  view.dispatch(view.state.tr.setMeta(key, "close"));
  unmount(open.host);
}

export const askBlockPlace = $prose(
  () =>
    new Plugin<Asking | null>({
      key,
      state: {
        init: () => null,
        apply(tr, was) {
          const meta = tr.getMeta(key) as Asking | "close" | undefined;
          if (meta) return meta === "close" ? null : meta;
          return was && tr.docChanged ? { ...was, at: tr.mapping.map(was.at) } : was;
        },
      },
      props: {
        decorations(state) {
          const open = key.getState(state);
          if (!open) return null;
          return DecorationSet.create(state.doc, [Decoration.widget(blockEnd(state, open.at), () => open.host, { key: "kasten-ask-block", side: 1, ignoreSelection: true, stopEvent: () => true })]);
        },
      },
      view: (view) => ({
        destroy() {
          const open = key.getState(view.state);
          if (open) unmount(open.host);
        },
      }),
    }),
);
