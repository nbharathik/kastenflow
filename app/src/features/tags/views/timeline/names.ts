// How wide a name is on the timeline, which says whether it has room in its
// bar or stands beside it, and how much room the next bar leaves it.

/** As `.kasten-tl-words` is set (timeline-bars.css). */
const SIZE = 13;
const WEIGHT = 500;
/** A usual letter's share of its size, where nothing can be measured (a test). */
const GUESS = 0.54;
/** Widths remembered at most. */
const MOST = 5000;

const known = new Map<string, number>();
let context: CanvasRenderingContext2D | null | undefined;

function measure(text: string): number {
  if (context === undefined) {
    context = typeof CanvasRenderingContext2D === "undefined" ? null : document.createElement("canvas").getContext("2d");
    if (context) context.font = `${WEIGHT} ${SIZE}px ${getComputedStyle(document.body).fontFamily}`;
  }
  return context ? context.measureText(text).width : text.length * SIZE * GUESS;
}

/** The width of a name in pixels, rounded up. */
export function nameWidth(text: string): number {
  let width = known.get(text);
  if (width === undefined) {
    if (known.size >= MOST) known.clear();
    known.set(text, (width = Math.ceil(measure(text))));
  }
  return width;
}
