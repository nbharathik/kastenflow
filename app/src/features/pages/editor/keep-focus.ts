// A block with a field of its own (code, a formula) can go away while the
// caret is in it: Ctrl+Z on a new one does that. The focus would fall out of
// the page with it, and the keys after it would do nothing. The text takes it.
// A block of code also takes the focus when it is only picked, and the arrows
// could then not go on to the block after it: the text keeps it.

import { NodeSelection, Plugin, PluginKey } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { $prose } from "@milkdown/kit/utils";

export const keepFocus = $prose(() => {
  let page: EditorView | null = null;
  let had: Element | null = null;
  const holder = (view: EditorView | null) => {
    const now = view?.dom.ownerDocument.activeElement ?? null;
    return now && view!.dom.contains(now) ? now : null;
  };
  return new Plugin({
    key: new PluginKey("KASTEN_KEEP_FOCUS"),
    // Looked at before the change is drawn.
    state: { init: () => null, apply: () => ((had = holder(page)), null) },
    view: (view) => {
      page = view;
      return {
        update() {
          const { activeElement, body } = view.dom.ownerDocument;
          const lost = activeElement === null || activeElement === body;
          const taken = had === view.dom && view.state.selection instanceof NodeSelection && activeElement?.classList.contains("cm-content");
          if (had && (lost || taken)) view.focus();
          had = null;
        },
        destroy: () => void (page = null),
      };
    },
  });
});
