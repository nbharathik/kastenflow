// A block with a field of its own (code, a formula) can go away while the
// caret is in it: Ctrl+Z on a new one does that. The focus would fall out of
// the page with it, and the keys after it would do nothing. The text takes it.

import { Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

export const keepFocus = $prose(() => {
  let page: EditorView | null = null;
  let had = false;
  const holds = (view: EditorView | null) => view !== null && view.dom.contains(view.dom.ownerDocument.activeElement);
  return new Plugin({
    key: new PluginKey("KASTEN_KEEP_FOCUS"),
    // Looked at before the change is drawn.
    state: { init: () => null, apply: () => ((had = holds(page)), null) },
    view: (view) => {
      page = view;
      return {
        update() {
          const { activeElement, body } = view.dom.ownerDocument;
          if (had && (activeElement === null || activeElement === body)) view.focus();
          had = false;
        },
        destroy: () => void (page = null),
      };
    },
  });
});
