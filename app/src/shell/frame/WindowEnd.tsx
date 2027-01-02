// What stands at the top right of the window for good: its actions, and the
// room of its own buttons. Panels beside the panes begin below this row, so
// opening one moves no button, and a second press at the same spot closes it.

import "./frame.css";

import { GlobalActions } from "../GlobalActions";

export function WindowEnd() {
  return (
    <div className="kasten-window-end" data-window-end="" data-tauri-drag-region="" data-ks-keep-focus="">
      <GlobalActions />
    </div>
  );
}
