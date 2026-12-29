// Where the numbers of a chart stand in the window: beside the chart, never outside the window.

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const GAP = 12;
/** How far it keeps from the edge of the window. */
const EDGE = 8;

/** To the right of the chart, else to its left, else below it; where none has room, at the right edge of the window. */
export function besideChart(chart: Rect, size: { w: number; h: number }, room: { w: number; h: number }): { left: number; top: number } {
  const keep = (at: number, length: number, whole: number): number => Math.round(Math.max(EDGE, Math.min(at, whole - EDGE - length)));
  const top = keep(chart.top, size.h, room.h);
  if (chart.right + GAP + size.w <= room.w - EDGE) return { left: keep(chart.right + GAP, size.w, room.w), top };
  if (chart.left - GAP - size.w >= EDGE) return { left: Math.round(chart.left - GAP - size.w), top };
  if (chart.bottom + GAP + size.h <= room.h - EDGE) return { left: keep(chart.left, size.w, room.w), top: Math.round(chart.bottom + GAP) };
  return { left: keep(room.w, size.w, room.w), top: keep(room.h, size.h, room.h) };
}
