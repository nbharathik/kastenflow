// Copy, cut and paste on the board come from the browser's own events, which
// need no permission and say what is on the clipboard now. They fall on the
// page's body when no text is selected, so they are heard on the document and
// taken when the board has the focus, or when only what is round it has (a board
// just opened) and the pointer is over the board; a field or a note being written
// in keeps its own. A paste goes where the pointer is over the board, else in
// the middle of what is in view.

import { useReactFlow } from "@xyflow/react";
import { useEffect, type RefObject } from "react";

import { copySelection, cutSelection } from "../state/clipboard";
import type { BoardController } from "../state/controller";
import { pasteFrom } from "../state/paste";
import { selectedNodes } from "../state/store";
import { editable } from "./useBoardKeys";

type Kind = "copy" | "cut" | "paste";

export function useClipboard(board: BoardController, wrapper: RefObject<HTMLElement | null>, presenting: boolean): void {
  const flow = useReactFlow();
  useEffect(() => {
    const root = wrapper.current;
    if (!root || presenting) return;
    let pointer: { x: number; y: number } | null = null;
    const onMove = (event: PointerEvent) => void (pointer = { x: event.clientX, y: event.clientY });
    const onLeave = () => void (pointer = null);
    const at = () => {
      const box = root.getBoundingClientRect();
      return flow.screenToFlowPosition(pointer ?? { x: box.left + box.width / 2, y: box.top + box.height / 2 });
    };
    /** Whether nothing has the focus but the page or the pane round the board, no words are selected and the pointer is over the board. */
    const under = (active: Element | null) => pointer !== null && (!active || (active.contains(root) && !editable(active))) && (document.getSelection()?.isCollapsed ?? true);
    /** Whether the event is the board's, and there is something to copy. */
    const ours = (kind: Kind, event: Event) => {
      const active = document.activeElement;
      if (event.defaultPrevented) return false;
      if (!under(active) && !(active && root.contains(active) && !editable(active))) return false;
      return kind === "paste" || selectedNodes(board.store.getState()).length > 0;
    };
    // The keys make these events outside a field only where the page says they may, by cancelling the "before" ones.
    const allow = (kind: Kind) => (event: Event) => {
      if (ours(kind, event)) event.preventDefault();
    };
    const take = (kind: Kind) => (event: Event) => {
      const data = (event as ClipboardEvent).clipboardData;
      if (!data || !ours(kind, event)) return;
      if (kind === "copy") copySelection(board, data);
      else if (kind === "cut") cutSelection(board, data);
      else if (!pasteFrom(board, data, at())) return;
      event.preventDefault();
      event.stopPropagation();
      // The keys that come next, Ctrl+Z first, are the board's too.
      if (!root.contains(document.activeElement)) root.focus({ preventScroll: true });
    };
    const kinds: Kind[] = ["copy", "cut", "paste"];
    const heard = kinds.flatMap((kind) => [[`before${kind}`, allow(kind)], [kind, take(kind)]] as const);
    // Before a page's editor hears it: a board can sit inside one.
    for (const [name, listener] of heard) document.addEventListener(name, listener, true);
    root.addEventListener("pointermove", onMove, { passive: true });
    root.addEventListener("pointerleave", onLeave);
    return () => {
      for (const [name, listener] of heard) document.removeEventListener(name, listener, true);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
    };
  }, [board, flow, wrapper, presenting]);
}
