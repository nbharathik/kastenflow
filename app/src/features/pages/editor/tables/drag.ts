// Dragging a row or a column by its handle, with pointer events as a block is
// dragged (menus/block-drag.ts). What is carried is dimmed where it was, the
// handle goes with the pointer, and one line shows where it will land. The
// page scrolls near its edges, a wide table sideways near its own. Letting go
// moves it in one step; Escape leaves everything as it was.
//
// The dimming and the line are laid over the table, not written into it: the
// editor would take a change of its cells for typing.

import { nudge, scrollerOf, SLOP, swallowClick } from "../../../../ui/pointer-drag";
import type { Axis, Span } from "./edit";
import { placeLayer, tableLayer, type TableBlockView } from "./view";

interface Press {
  owner: TableBlockView;
  axis: Axis;
  /** What is carried. */
  span: Span;
  /** The handle pressed. */
  grip: HTMLElement;
  event: PointerEvent;
  onLift(): void;
  /** Let go over the gap before row or column `gap`. */
  onDrop(gap: number): void;
  /** The press is over, dragged or not. */
  onEnd(): void;
}

const LINE = 2;

/** Follows a press on a handle; returns what ends it early, quietly (the table is going). */
export function pressLine({ owner, axis, span, grip, event, onLift, onDrop, onEnd }: Press): () => void {
  const pointer = event.pointerId;
  const start = { x: event.clientX, y: event.clientY };
  const along = (at: { x: number; y: number }) => (axis === "row" ? at.y : at.x);
  const table = owner.contentDOM;
  const node = owner.current;
  let now = start;
  let lifted = false;
  let veil: HTMLElement | null = null;
  let line: HTMLElement | null = null;
  /** Where each row or column begins, from the table's own edge, and where the last ends. */
  let edges: number[] = [];
  let grab = 0;
  let scroller: HTMLElement | null = null;
  let gap: number | null = null;
  let frame = 0;
  let done = false;

  const origin = () => {
    const box = table.getBoundingClientRect();
    return axis === "row" ? box.top : box.left;
  };

  /** The gap nearest to `at`, or null where what is carried would stay. */
  const gapAt = (at: number): number | null => {
    let found = 0;
    while (found < edges.length - 1 && at > (edges[found]! + edges[found + 1]!) / 2) found++;
    return found >= span.from && found <= span.to ? null : found;
  };

  const draw = () => {
    if (!line) return;
    const at = along(now) - origin();
    gap = gapAt(at);
    line.dataset.show = String(gap !== null);
    const end = edges.at(-1)!;
    if (gap !== null) {
      const place = Math.min(Math.max(edges[gap]! - LINE / 2, 0), end - LINE);
      const { width, height } = table.getBoundingClientRect();
      placeLayer(line, axis === "row" ? { left: 0, top: place, width, height: LINE } : { left: place, top: 0, width: LINE, height });
    }
    const root = owner.dom.getBoundingClientRect();
    const size = axis === "row" ? grip.offsetHeight : grip.offsetWidth;
    const room = axis === "row" ? root.height : root.width;
    const to = Math.min(Math.max(along(now) - (axis === "row" ? root.top : root.left) - grab, -size / 2), room - size / 2);
    grip.style.transform = axis === "row" ? `translate(0, ${to}px)` : `translate(${to}px, 0)`;
  };

  const tick = () => {
    frame = 0;
    const scrolled = scroller ? nudge(scroller, axis === "row" ? "y" : "x", along(now)) : false;
    draw();
    if (scrolled) frame = requestAnimationFrame(tick);
  };

  const lift = () => {
    lifted = true;
    const from = origin();
    const parts = [...(axis === "row" ? table.children : (table.children[0]?.children ?? []))].map((part) => part.getBoundingClientRect());
    edges = parts.map((box) => (axis === "row" ? box.top : box.left) - from);
    const last = parts.at(-1);
    edges.push(last ? (axis === "row" ? last.bottom : last.right) - from : 0);
    const held = grip.getBoundingClientRect();
    grab = along(start) - (axis === "row" ? held.top : held.left);
    scroller = axis === "row" ? scrollerOf(owner.dom) : owner.scroller;
    veil = tableLayer("kasten-page-table-veil");
    const area = owner.boxOf(axis, span);
    if (area) placeLayer(veil, area);
    line = tableLayer("kasten-page-table-line");
    line.dataset.show = "false";
    owner.scroller.append(veil, line);
    owner.dom.classList.add("is-moving");
    grip.classList.add("is-held");
    document.documentElement.classList.add("kasten-dragging-block");
    onLift();
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    // Let go somewhere the page never heard of it.
    if ((e.buttons & 1) === 0) return finish(false);
    now = { x: e.clientX, y: e.clientY };
    if (!lifted) {
      if (Math.hypot(now.x - start.x, now.y - start.y) < SLOP) return;
      lift();
    }
    e.preventDefault();
    if (!frame) frame = requestAnimationFrame(tick);
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    now = { x: e.clientX, y: e.clientY };
    draw();
    finish(true);
  };
  const onCancel = () => finish(false);
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    // Escape belongs to a drag; a mere press lets it through.
    if (lifted) {
      e.preventDefault();
      e.stopPropagation();
    }
    finish(false);
  };

  function finish(land: boolean, quiet = false): void {
    if (done) return;
    done = true;
    cancelAnimationFrame(frame);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("blur", onCancel);
    if (lifted) {
      veil?.remove();
      line?.remove();
      owner.dom.classList.remove("is-moving");
      grip.classList.remove("is-held");
      document.documentElement.classList.remove("kasten-dragging-block");
      // A drag, not a click: the handle's click opens its menu.
      swallowClick();
      // A table changed meanwhile (an agent, another window) keeps its rows where they are.
      if (land && !quiet && gap !== null && owner.current === node) onDrop(gap);
    }
    onEnd();
  }

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", onCancel);
  return () => finish(false, true);
}
