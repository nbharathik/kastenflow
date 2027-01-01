// Markup as a small picture, in short steps. The package's own way of drawing (export/raster.ts there) makes one large picture and may take
// its time; here hundreds are made while a person scrolls. So only the fonts whose letters are on the slide go in, which is most of the
// work of drawing it, and between the steps the window can answer.

import { drawnTogether } from "@kasten-slides/react/render-host";

import { setCapped } from "../../../lib/lru";

/** How long the browser has to draw before it is given up on. */
const PATIENCE = 20_000;
const QUALITY = 0.86;

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** The first and the last letter of each part of a `unicode-range`. */
function partsOf(range: string): [number, number][] {
  return range.split(",").flatMap((part): [number, number][] => {
    const found = /U\+([0-9A-F?]+)(?:-([0-9A-F]+))?/i.exec(part);
    if (!found) return [];
    const from = Number.parseInt(found[1]!.replaceAll("?", "0"), 16);
    return [[from, Number.parseInt(found[2] ?? found[1]!.replaceAll("?", "F"), 16)]];
  });
}

const FACE = /@font-face\s*\{[^}]*\}/g;

/** Fonts and other rules apart: most of a style is font files, and the same ones for slide after slide. */
const split = new Map<string, { rules: string; faces: { css: string; parts: [number, number][] }[] }>();
function splitOf(css: string) {
  let known = split.get(css);
  if (!known) {
    const faces = (css.match(FACE) ?? []).map((face) => ({ css: face, parts: partsOf(/unicode-range:\s*([^;}]+)/i.exec(face)?.[1] ?? "") }));
    known = { rules: css.replace(FACE, ""), faces };
    setCapped(split, css, known, 4);
  }
  return known;
}

/** The style in parts, without the font files none of `text` is written with. */
export function styleFor(css: string, text: string): string[] {
  const letters = [...new Set(text)].map((letter) => letter.codePointAt(0)!);
  const { rules, faces } = splitOf(css);
  return [...faces.filter(({ parts }) => parts.length === 0 || letters.some((letter) => parts.some(([from, to]) => letter >= from && letter <= to))).map((face) => face.css), rules];
}

/** Parts of styles as they stand in an address; a font file is large, and written out once. */
const written = new Map<string, string>();
function write(css: string): string {
  let known = written.get(css);
  if (known === undefined) setCapped(written, css, (known = encodeURIComponent(css.replaceAll("&", "&amp;").replaceAll("<", "&lt;"))), 40);
  return known;
}

function drawn(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    const timer = setTimeout(() => resolve(null), PATIENCE);
    const done = (found: HTMLImageElement | null) => () => {
      clearTimeout(timer);
      resolve(found);
    };
    image.onload = done(image);
    image.onerror = done(null);
    image.src = url;
  });
}

/** The kind of picture, by its first byte: a browser that writes no WebP gives a PNG. */
export const kindOf = (bytes: Uint8Array): string => (bytes[0] === 0x89 ? "image/png" : "image/webp");

/** Draws `html` styled by `css` at `scale` pixels to the unit; null when this browser cannot. */
export async function smallRaster(html: string, css: string, width: number, height: number, scale: number): Promise<Uint8Array | null> {
  // The markup was made in the same go as this is called.
  await pause();
  const [w, h] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
  const root = document.createElement("div");
  root.setAttribute("style", `width:${width}px;height:${height}px;margin:0;overflow:hidden`);
  root.innerHTML = html;
  drawnTogether(root);
  const styles = styleFor(css, root.textContent ?? "");
  const inner = new XMLSerializer().serializeToString(root);
  await pause();
  // At its own size, and made smaller by the canvas: see `svgDocument` in the package.
  const head = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="${width}" height="${height}"><div xmlns="http://www.w3.org/1999/xhtml"><style>`;
  const foot = `</style>${inner}</div></foreignObject></svg>`;
  // As text in the address, not as a file: a browser does not give back a drawing made from a file with markup in it.
  const image = await drawn(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(head)}${styles.map(write).join("")}${encodeURIComponent(foot)}`);
  if (!image) return null;
  await pause();
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  try {
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.drawImage(image, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", QUALITY));
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    // The window will not give the drawing back.
    return null;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
