// SVG pictures for PowerPoint. A PowerPoint file holds an SVG only with a PNG beside it, for the programs that cannot draw one, and
// the exporter looks for `<path>.png` and then `<stem>.png`. Icons, SVG code pictures and standalone SVGs have no such file, so this
// finds the one the host keeps or draws one with the browser; an SVG it cannot draw stays a grey box in the file, with a warning.

import { type ExportJob, eachOf } from "./job.ts";
import { loadImage, pixelsOf, toPng } from "./raster.ts";

/** The longest side of the PNG drawn from an SVG, in pixels: sharp when the slide shows it large, small enough to keep the file light. */
const SIDE = 1024;
/** The size of an SVG that says none, in units. */
const FALLBACK = 96;

/** Draws SVG source as a PNG `w` x `h` pixels; null when this browser cannot. */
export type SvgRaster = (svg: Uint8Array, w: number, h: number) => Promise<Uint8Array | null>;

/** What an SVG says its size is: its `width` and `height`, else its view box, else a square. */
export function svgSizeOf(source: string): { w: number; h: number } {
  const tag = /<svg\b[^>]*>/i.exec(source)?.[0] ?? "";
  const attribute = (name: string): string | undefined => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(tag)?.[1];
  const length = (value: string | undefined): number | null => {
    const found = /^\s*([0-9]*\.?[0-9]+)\s*(px)?\s*$/i.exec(value ?? "");
    const number = found ? Number(found[1]) : NaN;
    return number > 0 ? number : null;
  };
  const w = length(attribute("width"));
  const h = length(attribute("height"));
  if (w && h) return { w, h };
  const box = (attribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  const bw = box[2];
  const bh = box[3];
  if (box.length === 4 && bw !== undefined && bh !== undefined && bw > 0 && bh > 0) return { w: bw, h: bh };
  return { w: FALLBACK, h: FALLBACK };
}

/** The browser's drawing of an SVG as a PNG. */
export const rasterizeSvg: SvgRaster = async (svg, w, h) => {
  if (typeof document === "undefined" || typeof Image === "undefined") return null;
  const size = pixelsOf(w, h, 1);
  if (!size) return null;
  const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(new TextDecoder().decode(svg))}`);
  if (!image) return null;
  const canvas = document.createElement("canvas");
  canvas.width = size.w;
  canvas.height = size.h;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(image, 0, 0, size.w, size.h);
  const blob = await toPng(canvas);
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
};

/** Whether every PowerPoint can hold these bytes as they are: PNG, JPEG or GIF, or an SVG (which gets its twin). */
function officeHolds(bytes: Uint8Array): boolean {
  const starts = (...values: number[]): boolean => values.every((value, i) => bytes[i] === value);
  if (starts(0x89, 0x50, 0x4e, 0x47) || starts(0xff, 0xd8, 0xff) || starts(0x47, 0x49, 0x46, 0x38)) return true;
  return new TextDecoder().decode(bytes.subarray(0, 2048)).includes("<svg");
}

/** Redraws a picture the browser can read as a PNG; null when it cannot. */
export type BitmapRaster = (bytes: Uint8Array) => Promise<Uint8Array | null>;

export const redrawAsPng: BitmapRaster = async (bytes) => {
  if (typeof document === "undefined" || typeof Image === "undefined") return null;
  const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
  try {
    const image = await loadImage(url);
    const size = image ? pixelsOf(image.naturalWidth, image.naturalHeight, 1) : null;
    if (!image || !size) return null;
    const canvas = document.createElement("canvas");
    canvas.width = size.w;
    canvas.height = size.h;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0, size.w, size.h);
    const blob = await toPng(canvas);
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } finally {
    URL.revokeObjectURL(url);
  }
};

/**
 * Turns into PNG each picture in `found` that PowerPoint would show as a grey box or not at all (WebP, BMP, AVIF), under the same
 * name: the exporter tells a picture's kind from its bytes. One the browser cannot read is left, and the file says so.
 */
export async function officePictures(found: Map<string, Uint8Array>, raster: BitmapRaster = redrawAsPng, job: ExportJob = {}): Promise<void> {
  const redraw = async ([path, bytes]: [string, Uint8Array]): Promise<void> => {
    const png = await raster(bytes).catch(() => null);
    if (png) found.set(path, png);
  };
  await eachOf([...found].filter(([, bytes]) => !officeHolds(bytes)), "Converting the pictures", redraw, job);
}

/**
 * Puts in `found` a PNG for each SVG in it that has none: the one the host keeps beside it, or one drawn from the SVG. A picture the
 * browser cannot draw is left as it is.
 */
export async function svgTwins(found: Map<string, Uint8Array>, read: (path: string) => Promise<Uint8Array | undefined>, raster: SvgRaster = rasterizeSvg, job: ExportJob = {}): Promise<void> {
  const twin = async ([path, bytes]: [string, Uint8Array]): Promise<void> => {
    const stem = path.replace(/\.svg$/i, "");
    const twins = [`${path}.png`, `${stem}.png`];
    if (twins.some((name) => found.has(name))) return;
    try {
      for (const name of twins) {
        const png = await read(name);
        if (png) {
          found.set(name, png);
          return;
        }
      }
      const { w, h } = svgSizeOf(new TextDecoder().decode(bytes));
      const scale = SIDE / Math.max(w, h);
      const drawn = await raster(bytes, Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
      if (drawn) found.set(twins[0]!, drawn);
    } catch {
      // An SVG that cannot be drawn is a grey box in the file, and a warning.
    }
  };
  await eachOf([...found].filter(([path]) => /\.svg$/i.test(path)), "Drawing the icons", twin, job);
}
