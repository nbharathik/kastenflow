// A block with a field of its own (code, a formula) can go away while the
// caret is in it: Ctrl+Z on a new one does that. The focus would fall out of
// the page with it, and the keys after it would do nothing. The text takes it.
// A block of code also takes the focus when it is only picked, and the arrows
// could then not go on to the block after it: the text keeps it.

import { NodeSelection, Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

/** The editor on the page, and what had the focus in it before the last change. It is the state of one page, so nothing
 * of it is left when the editor shows another; the view fills it in, as a change is not told which view it is for. */
interface Held {
  view: EditorView | null;
  had: Element | null;
}

const key = new PluginKey<Held>("KASTEN_KEEP_FOCUS");

function focusIn(view: EditorView | null): Element | null {
  const now = view?.dom.ownerDocument.activeElement ?? null;
  return now && view!.dom.contains(now) ? now : null;
}

export const keepFocus = $prose(
  () =>
    new Plugin<Held>({
      key,
      // Looked at before the change is drawn.
      state: {
        init: () => ({ view: null, had: null }),
        apply: (_tr, held) => {
          held.had = focusIn(held.view);
          return held;
        },
      },
      view: (view) => {
        const take = () => {
          const held = key.getState(view.state);
          if (held) held.view = view;
          return held;
        };
        take();
        return {
          update() {
            const held = take();
            if (!held) return;
            const { had } = held;
            held.had = null;
            const { activeElement, body } = view.dom.ownerDocument;
            const lost = activeElement === null || activeElement === body;
            const taken = had === view.dom && view.state.selection instanceof NodeSelection && activeElement?.classList.contains("cm-content");
            if (had && (lost || taken)) view.focus();
          },
          destroy() {
            const held = key.getState(view.state);
            if (held?.view === view) held.view = null;
          },
        };
      },
    }),
);
