// A table row as a place to drop a row that is being put in order by hand: the
// upper half puts the dragged row above it, the lower half below. Only the row
// passed over redraws.

import { useState, type DragEvent } from "react";

import { droppedAt } from "../../../../lib/drop";
import type { NoteMeta } from "../../../../lib/vault/types";
import { ORDER_TYPE, type RowTools } from "./row-tools";

export function useOrderDrop(note: NoteMeta, tools: RowTools) {
  const [mark, setMark] = useState<"before" | "after" | null>(null);
  if (!tools.ordering) return { mark: null, handlers: {} };
  const after = (event: DragEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return box.height > 0 && event.clientY - box.top >= box.height / 2;
  };
  const handlers = {
    onDragOver(event: DragEvent<HTMLElement>) {
      if (!event.dataTransfer.types.includes(ORDER_TYPE)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      setMark(after(event) ? "after" : "before");
    },
    onDragLeave(event: DragEvent<HTMLElement>) {
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
      setMark(null);
    },
    onDrop(event: DragEvent<HTMLElement>) {
      setMark(null);
      const dragged = event.dataTransfer.getData(ORDER_TYPE).split("\n").filter(Boolean);
      if (!dragged[0]) return;
      event.preventDefault();
      // It slides to its place from where it was let go.
      droppedAt(dragged[0], { y: event.clientY - event.currentTarget.getBoundingClientRect().height / 2 });
      tools.dropRows(dragged, note.path, after(event));
    },
  };
  return { mark, handlers };
}
