// Tells a page that its text has changed, a moment after the last key. Which
// page is kept by view, so what waits in an editor that goes on to another
// page is dropped with the view it was typed in (the page has asked for it
// before that: `flush`).

import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

/** How long after the last change the page hears of it. */
const PAUSE_MS = 200;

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
        return {
          update(view) {
            const count = key.getState(view.state) ?? 0;
            if (count === told) return;
            told = count;
            clearTimeout(timer);
            timer = setTimeout(() => hearers.get(view)?.(view.state.doc), PAUSE_MS);
          },
          destroy: () => clearTimeout(timer),
        };
      },
    }),
);
