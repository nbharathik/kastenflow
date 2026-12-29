// Hangs the find bar in the top right corner of what scrolls, just under the
// pane's bar, wherever the text begins: first in the page's scrolling area,
// where it sticks and takes no room.

import { useLayoutEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function FindDock({ text, children }: { text: HTMLElement; children: ReactNode }) {
  const [dock] = useState(() => {
    const el = document.createElement("div");
    el.className = "kasten-find-dock";
    return el;
  });
  useLayoutEffect(() => {
    const main = text.closest(".kasten-page-main");
    if (main) main.prepend(dock);
    else text.closest(".kasten-page-editor")?.before(dock);
    return () => dock.remove();
  }, [dock, text]);
  return createPortal(children, dock);
}
