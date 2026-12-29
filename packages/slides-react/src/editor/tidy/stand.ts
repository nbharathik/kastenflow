// How a handful of boxes stand: in a row, a column or a grid, or in rows (or columns) that hold different numbers of them. People place
// things by eye, so boxes that are a little out of line, or overlap a little, still count as standing in one line.

import type { Box } from "../../theme/index.ts";

/** Boxes as places in the list they came in. `lines` are the rows when `along` is "x" and the columns when it is "y", each in order. */
export interface Stand {
  kind: "row" | "column" | "grid" | "rows" | "columns";
  along: "x" | "y";
  lines: number[][];
  /** The other lines of a grid (its columns), where every box has a place of its own in both. */
  across: number[][] | null;
}

/** Two boxes stand in one line when they share at least this much of the shorter one. */
const SHARED = 0.5;
/** The part of a grid's places that must be taken for it to be one. */
const FILLED = 0.6;

type Span = readonly [from: number, to: number];
const spanX = (box: Box): Span => [box.x, box.x + box.w];
const spanY = (box: Box): Span => [box.y, box.y + box.h];

function shares([a, b]: Span, [c, d]: Span): boolean {
  const least = Math.min(b - a, d - c);
  const both = Math.min(b, d) - Math.max(a, c);
  // A flat line has no height to share: it stands in the line it lies in.
  return least <= 0 ? both >= 0 : both >= least * SHARED;
}

/** The boxes in lines of those that share their span, each with one that shares its own; the lines in order. */
function linesOf(spans: readonly Span[]): number[][] {
  const line = spans.map((_, i) => i);
  spans.forEach((a, i) => {
    for (let j = 0; j < i; j++) {
      const [mine, other] = [line[i]!, line[j]!];
      if (mine !== other && shares(a, spans[j]!)) line.forEach((n, k) => n === other && (line[k] = mine));
    }
  });
  const groups = new Map<number, number[]>();
  line.forEach((n, i) => groups.set(n, [...(groups.get(n) ?? []), i]));
  const middle = (group: number[]) => group.reduce((sum, i) => sum + (spans[i]![0] + spans[i]![1]) / 2, 0) / group.length;
  return [...groups.values()].sort((a, b) => middle(a) - middle(b));
}

const sorted = (line: readonly number[], spans: readonly Span[]): number[] => [...line].sort((a, b) => spans[a]![0] - spans[b]![0] || spans[a]![1] - spans[b]![1] || a - b);

/** Whether no two boxes of a line stand on the same place along it. */
const clear = (lines: readonly number[][], spans: readonly Span[]): boolean => lines.every((line) => line.every((a, i) => line.slice(0, i).every((b) => !shares(spans[a]!, spans[b]!))));

/** How far apart the middles of the boxes are. */
function reach(spans: readonly Span[]): number {
  const middles = spans.map(([from, to]) => (from + to) / 2);
  return Math.max(...middles) - Math.min(...middles);
}

/** How these boxes stand, the likeliest way first; empty when they stand in no order that can be told. */
export function standsOf(boxes: readonly Box[]): Stand[] {
  if (boxes.length < 2) return [];
  const [xs, ys] = [boxes.map(spanX), boxes.map(spanY)];
  const all = boxes.map((_, i) => i);
  const row: Stand = { kind: "row", along: "x", lines: [sorted(all, xs)], across: null };
  const column: Stand = { kind: "column", along: "y", lines: [sorted(all, ys)], across: null };
  const rows = linesOf(ys).map((line) => sorted(line, xs));
  const columns = linesOf(xs).map((line) => sorted(line, ys));
  const n = boxes.length;

  // All of them side by side, or all under each other.
  if (rows.length === 1 && clear(rows, xs)) return [row, column];
  if (columns.length === 1 && clear(columns, ys)) return [column, row];
  if (rows.length === 1 && columns.length === 1) return reach(xs) >= reach(ys) ? [row, column] : [column, row];
  if (rows.length === n && columns.length === n) {
    // A staircase. One that goes down to the left reads from the top, so only a column keeps its order.
    const same = row.lines[0]!.every((id, i) => id === column.lines[0]![i]);
    if (!same) return [column];
    return reach(xs) >= reach(ys) ? [row, column] : [column, row];
  }
  const [rowsClear, columnsClear] = [clear(rows, xs), clear(columns, ys)];
  if (rows.length > 1 && columns.length > 1 && rowsClear && columnsClear && n >= rows.length * columns.length * FILLED) return [{ kind: "grid", along: "x", lines: rows, across: columns }];
  const loose: Stand[] = [];
  if (rowsClear) loose.push({ kind: "rows", along: "x", lines: rows, across: null });
  if (columnsClear) loose.push({ kind: "columns", along: "y", lines: columns, across: null });
  if (loose.length > 0) return loose.sort((a, b) => a.lines.length - b.lines.length);
  if (rows.length === 1) return [row];
  return columns.length === 1 ? [column] : [];
}
