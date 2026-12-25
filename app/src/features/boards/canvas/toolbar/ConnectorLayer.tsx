// The connection being drawn with the connector tool: a line from the side of
// its start that faces the pointer, and an outline on what it would join.

import { getBezierPath, Position, useStore } from "@xyflow/react";

import type { BoardSide } from "../../../../lib/vault/types";
import { useBoard } from "../context";
import type { Joining } from "../hooks/useConnector";
import { facingSides, shownRect, type Rect } from "../model/geometry";

const POSITIONS: Record<BoardSide, Position> = { top: Position.Top, right: Position.Right, bottom: Position.Bottom, left: Position.Left };

/** The middle of a side. */
function middle(r: Rect, side: BoardSide): { x: number; y: number } {
  if (side === "left" || side === "right") return { x: side === "left" ? r.x : r.x + r.width, y: r.y + r.height / 2 };
  return { x: r.x + r.width / 2, y: side === "top" ? r.y : r.y + r.height };
}

export function ConnectorLayer({ joining }: { joining: Joining }) {
  const board = useBoard();
  const [x, y, zoom] = useStore((s) => s.transform);
  const from = board.node(joining.from);
  if (!from) return null;
  const onScreen = (r: Rect): Rect => ({ x: r.x * zoom + x, y: r.y * zoom + y, width: r.width * zoom, height: r.height * zoom });
  const start = onScreen(shownRect(from));
  const target = joining.to ? board.node(joining.to) : undefined;
  const end = onScreen(target ? shownRect(target) : { ...joining.at, width: 0, height: 0 });
  const [leaves, enters] = facingSides(start, end);
  const a = middle(start, leaves);
  const b = middle(end, enters);
  const [path] = getBezierPath({ sourceX: a.x, sourceY: a.y, sourcePosition: POSITIONS[leaves], targetX: b.x, targetY: b.y, targetPosition: POSITIONS[enters], curvature: 0.3 });
  const outline = (r: Rect) => <rect x={r.x - 3} y={r.y - 3} width={r.width + 6} height={r.height + 6} rx={11} />;
  return (
    <svg className="kasten-sketch kasten-joining" aria-hidden="true">
      {outline(start)}
      {target && <g className="is-target">{outline(end)}</g>}
      <path d={path} />
      <circle cx={b.x} cy={b.y} r={4} />
    </svg>
  );
}
