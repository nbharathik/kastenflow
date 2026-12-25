// Dragging a view: within the sidebar's list to put it in order, or from "All
// views" into the list to pin it there. A line shows where it would land.

import type { DragEvent } from "react";

import { usePrefs } from "../../features/workspace/prefs";
import { droppedAt } from "../../lib/drop";
import { pinnedIds, placeNav } from "../nav";

/** The data type a view's id travels as. */
export const VIEW_DRAG = "application/x-kasten-view";

export function dragView(event: DragEvent<HTMLElement>, id: string): void {
  event.dataTransfer.setData(VIEW_DRAG, id);
  event.dataTransfer.effectAllowed = "move";
  const row = event.currentTarget;
  let over = false;
  // On the row itself, so that it is heard of wherever the view was let go.
  row.addEventListener("dragend", () => ((over = true), row.removeAttribute("data-dragging")), { once: true });
  // A frame later, or the picture the browser takes would be faint as well.
  requestAnimationFrame(() => {
    if (!over) row.dataset.dragging = "";
  });
}

/** Which of the pinned views, as drawn in `list`, a view let go at `y` would stand before; their number for the end. */
export function placeAt(tops: readonly { top: number; height: number }[], y: number): number {
  const at = tops.findIndex(({ top, height }) => y < top + height / 2);
  return at < 0 ? tops.length : at;
}

const pinnedRows = (list: HTMLElement) => [...list.querySelectorAll<HTMLElement>("[data-view][data-pinned]")];

/** The handlers of the list that takes views, with its line. */
export function takesViews(line: () => HTMLElement | null) {
  const hide = () => {
    const el = line();
    if (el) el.hidden = true;
  };
  return {
    onDragOver(event: DragEvent<HTMLElement>) {
      if (!event.dataTransfer.types.includes(VIEW_DRAG)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const el = line();
      const rows = pinnedRows(event.currentTarget);
      if (!el) return;
      const boxes = rows.map((row) => row.getBoundingClientRect());
      const at = placeAt(boxes, event.clientY);
      const top = boxes[at]?.top ?? boxes.at(-1)?.bottom ?? event.currentTarget.getBoundingClientRect().bottom;
      el.style.top = `${top - event.currentTarget.getBoundingClientRect().top}px`;
      el.hidden = false;
    },
    onDragLeave(event: DragEvent<HTMLElement>) {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) hide();
    },
    onDrop(event: DragEvent<HTMLElement>) {
      hide();
      const id = event.dataTransfer.getData(VIEW_DRAG);
      if (!id) return;
      event.preventDefault();
      const rows = pinnedRows(event.currentTarget);
      const before = rows[placeAt(rows.map((row) => row.getBoundingClientRect()), event.clientY)]?.dataset.view;
      // By name: a pinned view that is not there now (a plugin that is off) has no row, but keeps its place.
      const pinned: string[] = pinnedIds(usePrefs.getState().navPinned);
      const at = before === undefined ? pinned.length : pinned.indexOf(before);
      // From the middle of the pointer's row to its place.
      droppedAt(id, { y: event.clientY - (rows[0]?.getBoundingClientRect().height ?? 0) / 2 });
      usePrefs.getState().set({ navPinned: placeNav(pinned, id, at) });
    },
    onDragEnd: hide,
  };
}
