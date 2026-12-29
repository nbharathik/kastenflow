// The colours a browser answers with, as a PDF takes them.

import type { Paint } from "@kasten-slides/react/export-kit";

const known = new Map<string, Paint>();

function drawn(css: string): Paint {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return [0, 0, 0, 1];
  context.fillStyle = css;
  context.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
  return [r! / 255, g! / 255, b! / 255, a! / 255];
}

export function paintOf(css: string): Paint {
  let paint = known.get(css);
  if (!paint) {
    const n = (css.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).map(Number);
    if (css.startsWith("rgb") && n.length >= 3) paint = [n[0]! / 255, n[1]! / 255, n[2]! / 255, n[3] ?? 1];
    else if (css.startsWith("color(srgb ") && n.length >= 3) paint = [n[0]!, n[1]!, n[2]!, n[3] ?? 1];
    else paint = drawn(css);
    known.set(css, paint);
  }
  return paint;
}

export const faded = (paint: Paint, alpha: number): Paint => (alpha === 1 ? paint : [paint[0], paint[1], paint[2], paint[3] * alpha]);

/** `paint` laid over a solid ground. */
export const over = (paint: Paint, ground: Paint): Paint => {
  const mix = (i: 0 | 1 | 2) => paint[i] * paint[3] + ground[i] * (1 - paint[3]);
  return [mix(0), mix(1), mix(2), 1];
};

export const cssOf = (paint: Paint): string => `rgba(${paint.slice(0, 3).map((v) => Math.round(v * 255)).join(",")},${paint[3]})`;
