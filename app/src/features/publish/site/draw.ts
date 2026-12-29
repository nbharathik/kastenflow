// The pictures only a browser can make: drawings turned into pixels, the card
// a shared link shows, and a deck's slides. A test puts its own in their place.

import { drawCard, pngOf } from "./card";
import type { DrawnSlide } from "./slides";

export interface Draw {
  /** An SVG drawing as PNG, at twice its size; null when it cannot be drawn. */
  svg(bytes: Uint8Array): Promise<Uint8Array | null>;
  /** The picture a shared link shows, 1200 by 630, with a title and what it is a part of; null when it cannot be drawn. */
  card(title: string, over: string | null): Promise<Uint8Array | null>;
  /** The slides that are shown, in order; `deck` is the file. */
  slides(deck: Uint8Array, readAsset: (path: string) => Promise<Uint8Array>): Promise<DrawnSlide[]>;
}

/** No drawing has a longer side than this, in pixels. */
const MOST_SIDE = 3200;
const SCALE = 2;

export const browserDraw: Draw = {
  svg: async (bytes) => {
    // On paper: a drawing in black ink would be gone on a dark page, and the canvas has no theme.
    const text = new TextDecoder().decode(bytes).replace(/color-scheme:\s*light dark/g, "color-scheme: light");
    // A diagram's labels are HTML inside it with plain words beside them for whoever cannot draw that. Some browsers do not give the pixels of such a picture back.
    return (await pixels(text)) ?? (/<foreignObject/i.test(text) ? pixels(text.replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")) : null);
  },
  card: drawCard,
  slides: async (deck, readAsset) => (await import("./slides")).drawSlides(deck, readAsset),
};

async function pixels(svg: string): Promise<Uint8Array | null> {
  try {
    const { pictureSize } = await import("../../workspace/preview/picture-size");
    const size = pictureSize(new TextEncoder().encode(svg)) ?? { w: 800, h: 600 };
    const scale = Math.min(SCALE, MOST_SIDE / Math.max(size.w, size.h));
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized(svg, size))}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(size.w * scale));
    canvas.height = Math.max(1, Math.round(size.h * scale));
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await pngOf(canvas);
  } catch {
    return null;
  }
}

/** The drawing with a width and height of its own: some browsers draw nothing of one that has only a viewBox. */
function sized(svg: string, { w, h }: { w: number; h: number }): string {
  return svg.replace(/<svg\b[^>]*>/i, (tag) => (/\swidth\s*=\s*["'][\d.]+(?:px)?["']/i.test(tag) && /\sheight\s*=\s*["'][\d.]+(?:px)?["']/i.test(tag) ? tag : tag.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, "").replace(/^<svg/i, `<svg width="${w}" height="${h}"`)));
}
