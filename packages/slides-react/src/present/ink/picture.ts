// The ink of a slide as a picture of it, for a person who wants to keep what they drew: an SVG the size of the slide, clear where nothing
// was drawn, so that it lies over the slide as the ink did.

import type { InkColor, Stroke } from "./model.ts";

/** The colours of the ink as they are on the screen (ink.css has the same). */
const COLORS: Record<InkColor, string> = { red: "#ff3b30", blue: "#2f7bff", green: "#1fc26a", yellow: "#ffd60a", white: "#ffffff", black: "#111111" };

const round = (value: number): number => Math.round(value * 100) / 100;

export function inkPicture(strokes: readonly Stroke[], size: { w: number; h: number }): string {
  const lines = strokes.map(({ points, tool, color, width }) => {
    const places: string[] = [];
    for (let i = 0; i + 1 < points.length; i += 2) places.push(`${round((points[i] ?? 0) * size.w)},${round((points[i + 1] ?? 0) * size.h)}`);
    const look = tool === "highlighter" ? ' stroke-linecap="butt" opacity="0.4"' : ' stroke-linecap="round"';
    return `<polyline points="${places.join(" ")}" stroke="${COLORS[color]}" stroke-width="${round(width * size.w)}"${look}/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size.w}" height="${size.h}" viewBox="0 0 ${size.w} ${size.h}"><g fill="none" stroke-linejoin="round">${lines.join("")}</g></svg>\n`;
}
