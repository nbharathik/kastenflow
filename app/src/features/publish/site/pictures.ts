// The pictures of the site: named by what is in them, so that neither a
// file's name nor its folder is told. A photo goes out from the vault itself,
// where the app takes out what the camera wrote; a drawing goes out as pixels.

import { pictureSize } from "../../workspace/preview/picture-size";
import type { SiteFile } from "../types";
import type { Draw } from "./draw";

/** The largest picture that is sent. */
const MOST_BYTES = 10 * 1024 * 1024;
/** Drawings are drawn at twice their size, for sharp screens. */
export const DRAWN_AT = 2;

export interface SitePicture {
  file: SiteFile;
  type: string;
  bytes: Uint8Array;
  /** In CSS pixels; null when the bytes do not say. */
  size: { w: number; h: number } | null;
}

export type Loaded = SitePicture | { problem: string };

const ascii = (b: Uint8Array, at: number, text: string) => [...text].every((c, i) => b[at + i] === c.charCodeAt(0));

/** What the bytes are, whatever the file is called. */
export function kindOf(b: Uint8Array): { ext: string; type: string } | "svg" | null {
  if (b[0] === 0x89 && ascii(b, 1, "PNG")) return { ext: "png", type: "image/png" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", type: "image/jpeg" };
  if (ascii(b, 0, "GIF8")) return { ext: "gif", type: "image/gif" };
  if (ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) return { ext: "webp", type: "image/webp" };
  if (ascii(b, 4, "ftypavif") || ascii(b, 4, "ftypavis")) return { ext: "avif", type: "image/avif" };
  return /<svg[\s>]/i.test(new TextDecoder().decode(b.subarray(0, 4096))) ? "svg" : null;
}

export async function hashOf(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as BufferSource));
  return [...digest.subarray(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Whether a photo's camera was held on its side, so that it is shown with its width and height the other way round. */
export function onItsSide(b: Uint8Array): boolean {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let at = 2; at + 10 < b.length && b[at] === 0xff && b[at + 1] !== 0xda; at += 2 + view.getUint16(at + 2)) {
    if (b[at + 1] !== 0xe1 || !ascii(b, at + 4, "Exif")) continue;
    const tiff = at + 10;
    if (tiff + 8 > b.length) return false;
    const little = b[tiff] === 0x49;
    const first = tiff + view.getUint32(tiff + 4, little);
    if (first + 2 > b.length) return false;
    const count = view.getUint16(first, little);
    for (let i = 0; i < count && first + 14 + i * 12 <= b.length; i++) {
      const entry = first + 2 + i * 12;
      if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little) >= 5;
    }
    return false;
  }
  return false;
}

/** A picture this window drew, as a file of the site. */
export async function drawn(folder: string, png: Uint8Array, scale = 1): Promise<SitePicture> {
  const kind = kindOf(png);
  const { ext, type } = kind && kind !== "svg" ? kind : { ext: "png", type: "image/png" };
  const size = pictureSize(png);
  return { file: { path: `${folder}/files/${await hashOf(png)}.${ext}`, base64: base64(png) }, type, bytes: png, size: size && { w: size.w / scale, h: size.h / scale } };
}

/** The vault's picture at `path` as a file of the site, or why it stays here. */
export async function loadPicture(path: string, folder: string, readAsset: (path: string) => Promise<Uint8Array>, draw: Draw): Promise<Loaded> {
  const isDiagram = /\.drawio\.svg$/i.test(path);
  const name = (path.split("/").pop() ?? path).replace(/\.drawio\.svg$/i, "");
  let bytes: Uint8Array;
  try {
    bytes = await readAsset(path);
  } catch {
    return { problem: isDiagram ? `The diagram “${name}”: it has no picture yet` : `The picture “${name}”: it could not be read` };
  }
  const kind = kindOf(bytes);
  if (kind === null) return { problem: `The picture “${name}”: browsers do not show its kind` };
  if (kind === "svg") {
    const png = await draw.svg(bytes).catch(() => null);
    return png ? drawn(folder, png, DRAWN_AT) : { problem: `The picture “${name}”: this window could not draw it` };
  }
  if (bytes.length > MOST_BYTES) return { problem: `The picture “${name}”: it is larger than 10 MB` };
  const size = pictureSize(bytes);
  const turned = size && kind.ext === "jpg" && onItsSide(bytes) ? { w: size.h, h: size.w } : size;
  return { file: { path: `${folder}/files/${await hashOf(bytes)}.${kind.ext}`, asset: path }, type: kind.type, bytes, size: turned };
}
