// Pictures on their way into a file: how large they are, and drawn again as a PNG where a format holds no other kind (Word knows no
// WebP, and an SVG only beside a PNG).

import type { Asset } from "./types";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", bmp: "image/bmp", ico: "image/x-icon" };

export const extensionOf = (path: string): string => /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? "";
/** The kind of picture a path names; null for a file that is none. */
export const pictureType = (path: string): string | null => TYPES[extensionOf(path)] ?? null;

export interface Size {
  width: number;
  height: number;
}

/** The longest side a picture is drawn again at, in pixels: sharp on a page of paper, and no more memory than a photograph. */
const LONGEST = 3200;
/** How long a picture may take to be read, in milliseconds. */
const PATIENCE = 20_000;

/** Reads a picture with the browser; null when it cannot be drawn. The address is let go of by the caller's `use`. */
export async function withImage<T>(asset: Pick<Asset, "bytes" | "type">, use: (image: HTMLImageElement) => Promise<T> | T): Promise<T | null> {
  if (typeof document === "undefined" || typeof Image === "undefined") return null;
  // An SVG goes in as text: a canvas may refuse to be read after one that came from an object address.
  const address = asset.type === "image/svg+xml" ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new TextDecoder().decode(asset.bytes))}` : URL.createObjectURL(new Blob([asset.bytes as BlobPart], { type: asset.type }));
  try {
    const image = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      const timer = setTimeout(() => resolve(null), PATIENCE);
      const end = (made: HTMLImageElement | null) => {
        clearTimeout(timer);
        resolve(made);
      };
      img.onload = () => end(img);
      img.onerror = () => end(null);
      img.src = address;
    });
    return image ? await use(image) : null;
  } finally {
    if (address.startsWith("blob:")) URL.revokeObjectURL(address);
  }
}

const SVG_LENGTH = /^\s*([\d.]+)\s*(px|pt|cm|mm|in)?\s*$/;
const PX: Record<string, number> = { px: 1, pt: 96 / 72, cm: 96 / 2.54, mm: 96 / 25.4, in: 96 };

/** An SVG's size from its own head: a browser gives one without a width a size of its own choosing. */
export function svgSize(text: string): Size | null {
  const head = /<svg\b[^>]*>/i.exec(text)?.[0];
  if (!head) return null;
  const length = (name: string): number | null => {
    const found = SVG_LENGTH.exec(new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(head)?.[1] ?? "");
    return found ? Number(found[1]) * PX[found[2] ?? "px"]! : null;
  };
  const box = /\sviewBox\s*=\s*["']([^"']*)["']/i.exec(head)?.[1]?.trim().split(/[\s,]+/).map(Number);
  const width = length("width") ?? box?.[2];
  const height = length("height") ?? box?.[3];
  return width && height && width > 0 && height > 0 ? { width, height } : null;
}

const u16 = (b: Uint8Array, at: number) => (b[at]! << 8) | b[at + 1]!;
const u32 = (b: Uint8Array, at: number) => u16(b, at) * 65536 + u16(b, at + 2);

/** A picture's size from its first bytes, without drawing it; null for a kind that is not read here. */
export function sizeFromBytes(bytes: Uint8Array, type: string): Size | null {
  if (type === "image/svg+xml") return svgSize(new TextDecoder().decode(bytes.slice(0, 20_000)));
  if (type === "image/png" && bytes.length > 24) return { width: u32(bytes, 16), height: u32(bytes, 20) };
  if (type === "image/gif" && bytes.length > 10) return { width: bytes[6]! | (bytes[7]! << 8), height: bytes[8]! | (bytes[9]! << 8) };
  if (type !== "image/jpeg") return null;
  for (let at = 2; at + 9 < bytes.length; ) {
    if (bytes[at] !== 0xff) return null;
    const mark = bytes[at + 1]!;
    // The frame's head holds the size; C4, C8 and CC are other tables that only look like one.
    if (mark >= 0xc0 && mark <= 0xcf && mark !== 0xc4 && mark !== 0xc8 && mark !== 0xcc) return { width: u16(bytes, at + 7), height: u16(bytes, at + 5) };
    at += 2 + u16(bytes, at + 2);
  }
  return null;
}

/** The picture with its size filled in. A camera's picture that is stored on its side is measured by the browser, which turns it. */
export async function measured(asset: Asset): Promise<Asset> {
  if (asset.width && asset.height) return asset;
  const quick = asset.type === "image/jpeg" ? null : sizeFromBytes(asset.bytes, asset.type);
  const size = quick ?? (await withImage(asset, (image) => ({ width: image.naturalWidth, height: image.naturalHeight }))) ?? sizeFromBytes(asset.bytes, asset.type);
  return size && size.width > 0 && size.height > 0 ? { ...asset, ...size } : asset;
}

/** A hairline round the picture of a page or a slide, `by` pixels to a CSS pixel: white on white paper, nobody sees where it ends. */
export function edge(context: CanvasRenderingContext2D, by: number): void {
  const { width, height } = context.canvas;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.strokeStyle = "rgba(55, 53, 47, 0.25)";
  context.lineWidth = by;
  context.strokeRect(by / 2, by / 2, width - by, height - by);
}

/** `asset` drawn as a PNG (or a JPEG on white), `scale` pixels to a CSS pixel; with an `edge` when asked; null when this browser cannot draw it. */
export async function redrawn(asset: Asset, type: "image/png" | "image/jpeg" = "image/png", scale = asset.type === "image/svg+xml" ? 2 : 1, edged = false): Promise<Asset | null> {
  return withImage(asset, async (image) => {
    const width = asset.width ?? image.naturalWidth;
    const height = asset.height ?? image.naturalHeight;
    if (!(width > 0 && height > 0)) return null;
    const by = Math.min(scale, LONGEST / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * by));
    canvas.height = Math.max(1, Math.round(height * by));
    try {
      const context = canvas.getContext("2d");
      if (!context) return null;
      if (type === "image/jpeg") {
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (edged) edge(context, by);
      const blob = await new Promise<Blob | null>((resolve) => {
        try {
          canvas.toBlob(resolve, type, 0.9);
        } catch {
          // A canvas the browser will not let be read: the caller does without the picture.
          resolve(null);
        }
      });
      if (!blob) return null;
      const name = asset.name.replace(/\.[^.]+$/, "") + (type === "image/png" ? ".png" : ".jpg");
      return { bytes: new Uint8Array(await blob.arrayBuffer()), type, name, width, height, scale: by };
    } finally {
      // The pixels are given back now, not when the browser next tidies up.
      canvas.width = 0;
      canvas.height = 0;
    }
  });
}
