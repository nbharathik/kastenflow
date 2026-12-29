// The lines a dragged thing has landed on, over the board and in its own
// pixels: thin at every zoom, with short ends on a gap that matches another.

import { useStore as useFlow } from "@xyflow/react";
import { useStore } from "zustand";

import { useBoard } from "../context";

export function SnapLines() {
  const board = useBoard();
  const guides = useStore(board.guides, (s) => s.guides);
  const [x, y, zoom] = useFlow((s) => s.transform);
  if (guides.length === 0) return null;
  const d = guides.map((g) => {
    const down = g.axis === "x";
    const at = Math.round(g.at * zoom + (down ? x : y)) + 0.5;
    const from = Math.round(g.from * zoom + (down ? y : x));
    const to = Math.round(g.to * zoom + (down ? y : x));
    const line = (a: number, b: number, c: number, e: number) => (down ? `M${a} ${b}L${c} ${e}` : `M${b} ${a}L${e} ${c}`);
    const ends = g.kind === "spacing" ? line(at - 4, from, at + 4, from) + line(at - 4, to, at + 4, to) : "";
    return line(at, from, at, to) + ends;
  });
  return (
    <svg className="kasten-sketch kasten-snap" aria-hidden="true">
      <path d={d.join("")} />
    </svg>
  );
}
