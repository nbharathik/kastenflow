// Files pasted or dropped into a page live in the vault's assets/ folder and
// are linked relative to the page.

import { IMAGE_FILE } from "./file-url";
import type { VaultClient } from "./types";

/** The largest file a page takes, as in the core. */
export const MAX_ASSET_BYTES = 50 * 1024 * 1024;

/** The largest PDF the core keeps (sources/mod.rs `MAX_SOURCE_BYTES`). */
export const MAX_PDF_BYTES = 100 * 1024 * 1024;

const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/svg+xml": "svg", "image/avif": "avif" };

/** Whether the page can show the file as a picture. */
export function isImageFile(file: { name: string; type: string }): boolean {
  return IMAGE_FILE.test(file.name) || file.type in IMAGE_TYPES;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** The name to keep a file under. Pasted screenshots arrive nameless or
 * all called `image.png`, so they are named after when they were pasted. */
export function keptName(file: { name: string; type: string }, now: Date): string {
  const name = file.name.trim();
  if (name && !/^image\.\w+$/i.test(name)) return name;
  const ext = /\.(\w+)$/.exec(name)?.[1] ?? IMAGE_TYPES[file.type] ?? "bin";
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `Pasted image ${stamp}.${ext}`;
}

/** Whether the file is a PDF by what is in it, as in the core: the header stands in the first kilobyte. */
async function isPdf(file: File): Promise<boolean> {
  if (!/\.pdf$/i.test(file.name)) return false;
  return new TextDecoder("latin1").decode(await file.slice(0, 1024).arrayBuffer()).includes("%PDF-");
}

/** Keeps a pasted or dropped file in the vault's assets/ folder through the
 * core; resolves to its vault path. A PDF goes to sources/, as from Import,
 * so that a link to it opens the reader and it can be highlighted. */
export async function keepFile(client: Pick<VaultClient, "saveAsset" | "importSource">, file: File, now: Date = new Date()): Promise<string> {
  const name = keptName(file, now);
  const pdf = file.size > 0 && (await isPdf(file));
  const most = pdf ? MAX_PDF_BYTES : MAX_ASSET_BYTES;
  if (file.size > most) throw new Error(`“${name}” is over ${most / 1024 / 1024} MB; keep big files outside the vault and link to them`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  return pdf ? client.importSource(name, bytes) : client.saveAsset(name, bytes);
}

/** The link from the note at `from` to the vault file `to`, relative to the
 * note's folder: `../assets/x.png` from `projects/plan.md`. */
export function relativeLink(from: string, to: string): string {
  const base = from.split("/").slice(0, -1);
  const target = to.split("/");
  let common = 0;
  while (common < base.length && common < target.length - 1 && base[common] === target[common]) common++;
  return [...base.slice(common).map(() => ".."), ...target.slice(common)].join("/");
}

/** The vault path a link in the note at `from` points at, or null for web
 * links and links that leave the vault. A leading `/` starts at the vault. */
export function resolveLink(from: string, src: string): string | null {
  const link = src.trim();
  if (!link || /^[a-z][a-z0-9+.-]*:/i.test(link) || link.startsWith("//") || link.startsWith("#")) return null;
  let path = link.replace(/[?#].*$/, "");
  try {
    path = decodeURI(path);
  } catch {
    // Kept as written.
  }
  const parts = path.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (!parts.pop()) return null;
  }
  return parts.length ? parts.join("/") : null;
}
