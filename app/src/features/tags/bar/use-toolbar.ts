// The keys of a bar: one Tab stop for all its buttons (`kasten-bar-tool`),
// and ← → Home End between them. A field in it keeps its own keys, and so do
// the view's tabs.

import { useCallback, useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent, type RefObject } from "react";

const TOOL = ".kasten-bar-tool:not(:disabled)";

export function useToolbar(root: RefObject<HTMLElement | null>): { onFocus(event: FocusEvent): void; onKeyDown(event: KeyboardEvent): void } {
  const current = useRef<HTMLElement | null>(null);
  const tools = useCallback(() => [...(root.current?.querySelectorAll<HTMLElement>(TOOL) ?? [])], [root]);
  const settle = useCallback(() => {
    const all = tools();
    const stop = current.current && all.includes(current.current) ? current.current : all[0];
    for (const tool of all) tool.tabIndex = tool === stop ? 0 : -1;
  }, [tools]);
  // Buttons come and go with what is on.
  useLayoutEffect(settle);

  return {
    onFocus(event) {
      const tool = (event.target as Element).closest<HTMLElement>(TOOL);
      if (!tool || !root.current?.contains(tool)) return;
      current.current = tool;
      settle();
    },
    onKeyDown(event) {
      const target = event.target as HTMLElement;
      // What a menu or a panel opened from here gets is its own (React hands its keys on).
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !root.current?.contains(target) || !target.matches(TOOL)) return;
      const all = tools();
      const at = all.indexOf(target);
      const to = event.key === "ArrowRight" ? (at + 1) % all.length : event.key === "ArrowLeft" ? (at - 1 + all.length) % all.length : event.key === "Home" ? 0 : event.key === "End" ? all.length - 1 : -1;
      if (to < 0) return;
      event.preventDefault();
      all[to]!.focus();
    },
  };
}
