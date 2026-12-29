// Alt+Shift+Left and Alt+Shift+Right move the block around the caret into the
// column on that side: the keyboard way of dragging a block across (Alt+Shift
// with Up and Down moves it up and down the page). Alt+Left and Alt+Right are
// the window's Back and Forward, and Ctrl+Alt+Right splits the pane, so the
// editor leaves those to it. On a Mac the same keys select by word in text, so
// there they act on a selected block only.

import { keydownHandler } from "@milkdown/kit/prose/keymap";
import { NodeSelection, Plugin, PluginKey } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

import { tableAround } from "../tables/ops";
import { moveAcross } from "./ops";

const mac = () => typeof navigator !== "undefined" && /mac/i.test(navigator.platform);

export const columnsKeys = $prose(() => {
  const handle = keydownHandler({
    "Alt-Shift-ArrowLeft": moveAcross(-1),
    "Alt-Shift-ArrowRight": moveAcross(1),
  });
  return new Plugin({
    key: new PluginKey("KASTEN_COLUMNS_KEYS"),
    props: {
      handleKeyDown(view, event) {
        // Option+Shift+Arrow selects by word on a Mac, where it moves a selected block only.
        if (mac() && event.altKey && !(view.state.selection instanceof NodeSelection)) return false;
        // In a table they move its columns (tables/move-keys.ts).
        if (!(view.state.selection instanceof NodeSelection) && tableAround(view.state)) return false;
        return handle(view, event);
      },
    },
  });
});
