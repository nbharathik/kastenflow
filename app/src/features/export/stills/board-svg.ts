// The picture of a whole whiteboard, written as an SVG from the board's data: sections behind, then connections, everything else in the
// board's order, and the words on the connections on top. Its words are real text, so it is sharp at every size. Pure.

import { getBezierPath, getSmoothStepPath, getStraightPath, Position } from "@xyflow/react";

import type { BoardEdge, BoardNode, BoardSide, BoardView } from "../../../lib/vault/types";
import { edgeSides } from "../../boards/canvas/model/flow";
import { area, bounds, shownRect, type Rect } from "../../boards/canvas/model/geometry";
import { hiddenIds, insideCount } from "../../boards/canvas/model/sections";
import { drawNode, type Drawing, type Seen } from "./board-nodes";
import { esc, mix, n, PALETTES, SANS, tag, textLine, tintOf, type Palette } from "./board-paint";
import { fitted, widthOf, wrap, type TextLine } from "./board-text";

/** The room around what is on the board. */
const MARGIN = 24;

export interface BoardPicture {
  svg: string;
  width: number;
  height: number;
  /** Some words did not fit in their box, or are in a folded section: the picture alone does not say them. */
  cut: boolean;
}

const POSITIONS: Record<BoardSide, Position> = { top: Position.Top, right: Position.Right, bottom: Position.Bottom, left: Position.Left };
/** Which way an edge runs as it comes to a side of a box, as a unit vector. */
const INTO: Record<BoardSide, [number, number]> = { top: [0, 1], right: [-1, 0], bottom: [0, -1], left: [1, 0] };

function middleOf(r: Rect, side: BoardSide): [number, number] {
  if (side === "top") return [r.x + r.width / 2, r.y];
  if (side === "bottom") return [r.x + r.width / 2, r.y + r.height];
  return [side === "left" ? r.x : r.x + r.width, r.y + r.height / 2];
}

/** An arrowhead with its tip at `tip`, pointing along `way`. */
function arrow([x, y]: readonly [number, number], [dx, dy]: readonly [number, number], fill: string): string {
  const [bx, by] = [x - dx * 10, y - dy * 10];
  return tag("path", { d: `M${n(x)} ${n(y)}L${n(bx - dy * 4.9)} ${n(by + dx * 4.9)}L${n(bx + dy * 4.9)} ${n(by - dx * 4.9)}Z`, fill });
}

interface DrawnEdge {
  line: string;
  label: string;
  /** Every point its path names: a curve stays within them. */
  points: Rect[];
}

function drawEdge(edge: BoardEdge, from: BoardNode, to: BoardNode, palette: Palette): DrawnEdge {
  const [a, b] = edgeSides(edge, from, to);
  const start = middleOf(shownRect(from), a);
  const end = middleOf(shownRect(to), b);
  const ends = { sourceX: start[0], sourceY: start[1], targetX: end[0], targetY: end[1] };
  const turns = { ...ends, sourcePosition: POSITIONS[a], targetPosition: POSITIONS[b] };
  const [d, labelX, labelY] = edge.line === "straight" ? getStraightPath(ends) : edge.line === "elbow" ? getSmoothStepPath({ ...turns, borderRadius: 10, offset: 24 }) : getBezierPath({ ...turns, curvature: 0.3 });
  const color = tintOf(palette, edge.color) ?? mix(palette.ink, palette.board, 0.45);

  const long = Math.hypot(end[0] - start[0], end[1] - start[1]) || 1;
  const along: [number, number] = [(end[0] - start[0]) / long, (end[1] - start[1]) / long];
  const straight = edge.line === "straight";
  let line = tag("path", { d, fill: "none", stroke: color, "stroke-width": "1.75", "stroke-linecap": "round", "stroke-dasharray": edge.dash ? "7 6" : undefined });
  if ((edge.toEnd ?? "arrow") === "arrow") line += arrow(end, straight ? along : INTO[b], color);
  if (edge.fromEnd === "arrow") line += arrow(start, straight ? [-along[0], -along[1]] : INTO[a], color);

  const numbers = (d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) ?? []).map(Number);
  const points: Rect[] = [];
  for (let i = 0; i + 1 < numbers.length; i += 2) points.push({ x: numbers[i]!, y: numbers[i + 1]!, width: 0, height: 0 });

  let label = "";
  if (edge.label?.trim()) {
    const lines = fitted(wrap([{ text: edge.label.trim() }], 13, 222).map((runs): TextLine => ({ runs, size: 13, height: 20, indent: 0 })), 60, 222).lines;
    const width = Math.max(...lines.map((one) => widthOf(one.runs.map((run) => run.text).join(""), 13))) + 18;
    const height = lines.length * 20 + 4;
    const at: Rect = { x: labelX - width / 2, y: labelY - height / 2, width, height };
    points.push(at);
    label = tag("rect", { ...at, rx: 6, fill: palette.card, stroke: tintOf(palette, edge.color) ?? palette.line }) + lines.map((one, i) => textLine(one, labelX, at.y + 2 + i * 20, palette, { middle: true })).join("");
  }
  return { line, label, points };
}

/** The picture of `board`, or null for an empty one. */
export function boardSvg(board: Pick<BoardView, "title" | "nodes" | "edges">, seen: ReadonlyMap<string, Seen>, theme: "light" | "dark", description: string): BoardPicture | null {
  const palette = PALETTES[theme];
  const hidden = hiddenIds(board.nodes);
  const nodes = board.nodes.filter((node) => !hidden.has(node.id));
  let cut = hidden.size > 0;
  const drawing: Drawing = { palette, seen, inside: (section) => insideCount(board.nodes, section), cut: () => void (cut = true) };

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const edges = board.edges.flatMap((edge) => {
    const [from, to] = [byId.get(edge.from), byId.get(edge.to)];
    return from && to ? [drawEdge(edge, from, to, palette)] : [];
  });
  const all = bounds([...nodes.map(shownRect), ...edges.flatMap((edge) => edge.points)]);
  if (!all) return null;

  const sections = nodes.filter((node) => node.kind === "group").sort((a, b) => area(b) - area(a));
  const others = nodes.filter((node) => node.kind !== "group");
  const inside = [...sections.map((node) => drawNode(node, drawing)), ...edges.map((edge) => edge.line), ...others.map((node) => drawNode(node, drawing)), ...edges.map((edge) => edge.label)].join("\n");

  const [x, y] = [Math.floor(all.x - MARGIN), Math.floor(all.y - MARGIN)];
  const width = Math.ceil(all.x + all.width + MARGIN) - x;
  const height = Math.ceil(all.y + all.height + MARGIN) - y;
  const ground = theme === "dark" ? tag("rect", { x, y, width, height, fill: palette.board }) : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}" font-family="${esc(SANS)}"><title>${esc(board.title)}</title><desc>${esc(description)}</desc>\n${ground}${inside}\n</svg>\n`;
  return { svg, width, height, cut };
}
