// The edges of the pop-up chat that set its size: the two that are free of
// the window's corner, and the corner between them. Each is a splitter: drag
// it, or focus it and use the arrow keys (with Shift for bigger steps). A
// double-click goes back to the usual size, and Escape during a drag to the
// size before it.

import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";

import { BIG_STEP, STEP } from "../../ui/ResizeHandle";
import { limitsIn, POPUP, resized, type PopupPlace } from "./popup-place";
import type { Popup } from "./use-popup";

type Edge = "width" | "height" | "both";

const LABELS: Record<Edge, string> = { width: "Chat width", height: "Chat height", both: "Chat size" };

function PopupEdge({ edge, popup }: { edge: Edge; popup: Popup }) {
  const drag = useRef<{ x: number; y: number; from: PopupPlace; last: PopupPlace } | null>(null);
  const { place, size, area, button } = popup;
  // What is on screen is what a drag starts from, also where the window is too small for the size that is wanted.
  const now: PopupPlace = { corner: place.corner, ...size };
  const by = (from: PopupPlace, dx: number, dy: number) => {
    const next = resized(from, edge === "height" ? 0 : dx, edge === "width" ? 0 : dy, area, button);
    // The side that is not being moved keeps the size the person gave it.
    return { corner: place.corner, width: edge === "height" ? place.width : next.width, height: edge === "width" ? place.height : next.height };
  };
  /** What stops listening for Escape. */
  const quiet = useRef(() => {});
  // The chat may go away under the pointer.
  useEffect(() => () => quiet.current(), []);
  const end = () => {
    const done = drag.current;
    drag.current = null;
    quiet.current();
    document.body.classList.remove("kasten-resizing");
    if (done) popup.keep(done.last);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.shiftKey ? BIG_STEP : STEP;
    const [dx, dy] = event.key === "ArrowLeft" ? [-step, 0] : event.key === "ArrowRight" ? [step, 0] : event.key === "ArrowUp" ? [0, -step] : event.key === "ArrowDown" ? [0, step] : [0, 0];
    if (!(edge === "height" ? dy : dx)) return;
    event.preventDefault();
    popup.keep(by(now, dx, dy));
  };
  const { maxWidth, maxHeight } = limitsIn(area, place.corner, button);
  return (
    <div
      role="separator"
      aria-orientation={edge === "height" ? "horizontal" : "vertical"}
      aria-label={LABELS[edge]}
      aria-valuenow={edge === "height" ? size.height : size.width}
      aria-valuemin={edge === "height" ? POPUP.minHeight : POPUP.minWidth}
      aria-valuemax={edge === "height" ? maxHeight : maxWidth}
      // The two edges do all the keyboard needs.
      tabIndex={edge === "both" ? -1 : 0}
      className="kasten-chat-edge"
      data-edge={edge}
      onPointerDown={(event: PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        document.body.classList.add("kasten-resizing");
        const start = { x: event.clientX, y: event.clientY, from: now, last: place };
        drag.current = start;
        const onKey = (key: globalThis.KeyboardEvent) => {
          if (key.key !== "Escape") return;
          key.preventDefault();
          key.stopPropagation();
          start.last = place;
          end();
        };
        window.addEventListener("keydown", onKey, true);
        quiet.current = () => window.removeEventListener("keydown", onKey, true);
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start) return;
        start.last = by(start.from, event.clientX - start.x, event.clientY - start.y);
        popup.resize(start.last);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onDoubleClick={() => popup.keep({ corner: place.corner, width: edge === "height" ? place.width : POPUP.width, height: edge === "width" ? place.height : POPUP.height })}
      onKeyDown={onKeyDown}
    />
  );
}

export function PopupEdges({ popup }: { popup: Popup }) {
  return (
    <>
      <PopupEdge edge="width" popup={popup} />
      <PopupEdge edge="height" popup={popup} />
      <PopupEdge edge="both" popup={popup} />
    </>
  );
}
