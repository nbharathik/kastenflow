// The passages of a page the chat was asked about, kept in their place while
// the page is edited. An answer in the chat may come long after the question,
// and goes back to exactly the words it is about (features/chat/asked). The
// plugin also lists its editor among the open ones (live.ts).

import { parserCtx, serializerCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { Plugin, PluginKey, type EditorState } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

import { foldKeyCtx, LOAD_META } from "../sections/key";
import type { AiRange } from "./ai";
import { listEditor, liveChanged } from "./live";

/** One passage. What is typed at its edges is not part of it, but words that an undo brings back there are: both readings are kept. */
interface Tracked {
  inner: AiRange;
  outer: AiRange;
}
type Kept = ReadonlyMap<string, Tracked>;

const key = new PluginKey<Kept>("KASTEN_AI_TRACKED");
const NONE: Kept = new Map();
/** The passages one page keeps; the oldest goes first. */
const MOST = 40;

/** Keeps `range` under `id` from now on. */
export function track(view: EditorView, id: string, range: AiRange): void {
  view.dispatch(view.state.tr.setMeta(key, { id, range }).setMeta("addToHistory", false));
}

/** Where the passage may be now: both readings, or none when this editor never had it. */
export function trackedIn(state: EditorState, id: string): AiRange[] {
  const found = key.getState(state)?.get(id);
  return found ? [found.inner, found.outer] : [];
}

/** Marks `tr` as leaving the passage `id` at `range`, which it has just written. */
export const settles = <T extends { setMeta(key: PluginKey, value: unknown): T }>(tr: T, id: string, range: AiRange): T => tr.setMeta(key, { id, range });

export const trackedPlugin = $prose(
  (ctx: Ctx) =>
    new Plugin<Kept>({
      key,
      state: {
        init: () => NONE,
        apply(tr, was) {
          // Another text altogether: nothing of the last one is followed.
          if (tr.getMeta(LOAD_META) === true) return NONE;
          const meta = tr.getMeta(key) as { id: string; range: AiRange } | undefined;
          if (!meta && (!tr.docChanged || was.size === 0)) return was;
          const next = new Map<string, Tracked>();
          for (const [id, { inner, outer }] of was) {
            const from = tr.mapping.map(inner.from, 1);
            next.set(id, {
              inner: { from, to: Math.max(from, tr.mapping.map(inner.to, -1)) },
              outer: { from: tr.mapping.map(outer.from, -1), to: tr.mapping.map(outer.to, 1) },
            });
          }
          if (meta) {
            next.delete(meta.id);
            next.set(meta.id, { inner: meta.range, outer: meta.range });
            if (next.size > MOST) next.delete(next.keys().next().value!);
          }
          return next;
        },
      },
      view(view) {
        let visited = false;
        let loaded = false;
        let editable = view.editable;
        const unlist = listEditor({
          view,
          page: () => ctx.get(foldKeyCtx.key),
          loaded: () => loaded,
          visited: () => visited || view.hasFocus(),
          parse: (markdown) => ctx.get(parserCtx)(markdown) ?? null,
          serialize: (doc) => ctx.get(serializerCtx)(doc),
        });
        const seen = () => (visited = true);
        view.dom.addEventListener("focusin", seen);
        return {
          update(_view, before) {
            if (!loaded && before.doc !== view.state.doc) {
              loaded = true;
              liveChanged();
            }
            if (view.editable === editable) return;
            editable = view.editable;
            liveChanged();
          },
          destroy() {
            view.dom.removeEventListener("focusin", seen);
            unlist();
          },
        };
      },
    }),
);
