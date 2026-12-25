// Tells a page that its text has changed, a moment after the last key, and now
// and then while somebody types on without a pause: the app can end at any
// moment, and until then those words would be on the screen alone. Which
// page is kept by view, so what waits in an editor that goes on to another
// page is dropped with the view it was typed in (the page has asked for it
// before that: `flush`).

import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

/** How long after the last change the page hears of it. */
const PAUSE_MS = 200;
/** How long somebody can type on before it hears of it all the same. */
const EVERY_MS = 2_000;
/** Hearing of it (the page is written out) takes no more than this share of the time: a very long page hears less often. */
const SHARE = 1 / 20;

const hearers = new WeakMap<EditorView, (doc: Node) => void>();

/** Has `hear` told of the changes in `view`. */
export const hearChanges = (view: EditorView, hear: (doc: Node) => void): void => void hearers.set(view, hear);

const key = new PluginKey<number>("KASTEN_CHANGES");

export const pageChanges = $prose(
  () =>
    new Plugin<number>({
      key,
      // Counts the changes a person made; loading a page, and what tidies up after a change, are none.
      state: { init: () => 0, apply: (tr, count) => (tr.docChanged && tr.getMeta("addToHistory") !== false ? count + 1 : count) },
      view: () => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        let told = 0;
        /** Since when the page has not heard of a change. */
        let since: number | undefined;
        let every = EVERY_MS;
        return {
          update(view) {
            const count = key.getState(view.state) ?? 0;
            if (count === told) return;
            told = count;
            const now = performance.now();
            since ??= now;
            clearTimeout(timer);
            timer = setTimeout(
              () => {
                since = undefined;
                const began = performance.now();
                hearers.get(view)?.(view.state.doc);
                every = Math.max(EVERY_MS, (performance.now() - began) / SHARE);
              },
              Math.max(0, Math.min(PAUSE_MS, since + every - now)),
            );
          },
          destroy: () => clearTimeout(timer),
        };
      },
    }),
);
