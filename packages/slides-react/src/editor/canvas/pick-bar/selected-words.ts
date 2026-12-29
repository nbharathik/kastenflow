// The words selected in the open text box or table cell: where they stand on the slide, for the small bar over them. While the mouse is
// still selecting, and while nothing but the caret is there, there are none, so the bar is away while a person types.

import type { Rect } from "@kasten-slides/canvas";
import { type RefObject, useEffect, useState } from "react";

const near = (a: Rect | null, b: Rect | null): boolean => a === b || (a !== null && b !== null && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5);

/** The box of the words selected on the page `layer` lies over, in the layer's pixels. */
function selectedWords(layer: HTMLElement): Rect | null {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0 || selection.toString() === "") return null;
  const range = selection.getRangeAt(0);
  const within = range.commonAncestorContainer;
  const holder = within instanceof Element ? within : within.parentElement;
  if (!holder?.closest("[contenteditable='true']") || !layer.closest(".ks-page")?.contains(holder)) return null;
  const box = range.getBoundingClientRect?.();
  if (!box) return null;
  const page = layer.getBoundingClientRect();
  return { x: box.left - page.left, y: box.top - page.top, w: box.width, h: box.height };
}

/** The box of the words selected while a text box is open, or null. Keeps the last one while a field of the bar has the focus. */
export function useSelectedWords(layer: RefObject<HTMLElement | null>, open: boolean, zoom: number): Rect | null {
  const [words, setWords] = useState<Rect | null>(null);
  useEffect(() => {
    if (!open) return setWords(null);
    let frame = 0;
    let pressed = false;
    const read = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const node = layer.current;
        // A field of the bar, or of a palette opened from it, takes the selection from the words, but not what the bar is about.
        if (!node || node.contains(document.activeElement) || document.activeElement?.closest(".ks-popover")) return;
        const next = pressed ? null : selectedWords(node);
        setWords((now) => (near(now, next) ? now : next));
      });
    };
    const down = (event: PointerEvent) => {
      if (event.target instanceof Node && layer.current?.contains(event.target)) return;
      pressed = event.target instanceof Element && event.target.closest(".ks-page") !== null;
      if (pressed) read();
    };
    const up = () => {
      pressed = false;
      read();
    };
    read();
    document.addEventListener("selectionchange", read);
    document.addEventListener("keyup", read, true);
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", up, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("selectionchange", read);
      document.removeEventListener("keyup", read, true);
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", up, true);
    };
  }, [layer, open, zoom]);
  return words;
}
