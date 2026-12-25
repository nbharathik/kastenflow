// Any other file in a page: a PDF by its first page and how many there are, a picture as it is, sound and video by their length, and the
// rest by name and kind. A line of words is the least there is.

import { fileUrl } from "../../../lib/vault/file-url";
import type { SourceInfo } from "../../../lib/vault/types";
import { cleanSvg } from "../clean-svg";
import { fileStem } from "../names";
import { edge, extensionOf, pictureType } from "../pictures";
import type { Asset, Still } from "../types";
import { bytesOf, counted, fileNameOf, missing, said, stemOf } from "./parts";
import type { StillContext, Thing } from "./registry";

/** How wide a PDF's page is shown, in CSS pixels, and drawn for each of them. */
const PAGE_WIDTH = 420;
const PAGE_SCALE = 3;
/** How long a sound or a video may take to say its length, in milliseconds. */
const PATIENCE = 5000;

const SOUND = new Set(["mp3", "m4a", "wav", "ogg", "oga", "opus", "flac", "aac"]);
const VIDEO = new Set(["mp4", "m4v", "mov", "webm", "mkv", "avi", "ogv"]);
const KINDS: Record<string, string> = { tex: "LaTeX document", bib: "Bibliography", docx: "Word document", doc: "Word document", xlsx: "Excel workbook", xls: "Excel workbook", pptx: "PowerPoint presentation", ppt: "PowerPoint presentation", csv: "Table (CSV)", txt: "Text file", zip: "Archive", json: "Data file (JSON)", epub: "E-book", html: "Web page" };

/** "820 bytes", "1.4 MB". */
export function sizeWords(bytes: number): string {
  if (bytes < 1000) return counted(bytes, "byte");
  const [value, unit] = bytes < 999_500 ? [bytes / 1000, "KB"] : bytes < 999_500_000 ? [bytes / 1_000_000, "MB"] : [bytes / 1_000_000_000, "GB"];
  return `${value.toLocaleString(undefined, { maximumFractionDigits: value < 10 ? 1 : 0 })} ${unit}`;
}

/** "3:05", "1:02:09". */
export function lengthWords(seconds: number): string {
  const all = Math.round(seconds);
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
  const two = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** Page `number` of a PDF as a picture, and how many pages it has. */
async function pdfPage(bytes: Uint8Array, number: number, name: string): Promise<{ pages: number; picture: Asset | null }> {
  const { openPdf } = await import("../../sources/pdf/load");
  const doc = await openPdf(bytes);
  try {
    const pages = doc.numPages;
    const page = await doc.getPage(Math.min(Math.max(1, number), pages));
    const viewport = page.getViewport({ scale: (PAGE_WIDTH / page.getViewport({ scale: 1 }).width) * PAGE_SCALE });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    try {
      await page.render({ canvas, viewport }).promise;
      const context = canvas.getContext("2d");
      if (context) edge(context, PAGE_SCALE);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
      const picture = blob && { bytes: new Uint8Array(await blob.arrayBuffer()), type: "image/jpeg", name: `${name}.jpg`, width: PAGE_WIDTH, height: Math.round(viewport.height / PAGE_SCALE), scale: PAGE_SCALE };
      return { pages, picture };
    } catch {
      // A page that cannot be drawn leaves the PDF its name and its number of pages.
      return { pages, picture: null };
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  } finally {
    void doc.loadingTask.destroy();
  }
}

async function pdfStill(path: string, thing: Thing, ctx: StillContext): Promise<Still> {
  // Without the list the file's own name serves.
  const source: SourceInfo | undefined = (await ctx.client.sources().catch(() => [])).find((s) => s.path === path);
  const title = source?.title ?? stemOf(path);
  const number = Number(/(?:^|&)page=(\d+)/.exec(thing.part)?.[1] ?? 1);
  let found: Awaited<ReturnType<typeof pdfPage>>;
  try {
    found = await pdfPage(await ctx.client.readSource(path), number, fileStem(title));
  } catch {
    ctx.signal?.throwIfAborted();
    if (!source) return path.startsWith("sources/") ? missing("PDF", title) : { title, description: "PDF" };
    return { title, description: `PDF, ${sizeWords(source.bytes)}` };
  }
  const about = `PDF, ${counted(found.pages, "page")}`;
  const which = Math.min(Math.max(1, number), found.pages);
  if (!found.picture) return { title, description: about };
  return { title, description: `${which === 1 ? "The first page" : `Page ${which}`} of the PDF “${title}”.`, picture: found.picture, blocks: [said(about)] };
}

/** How long a sound or a video is; null when this window cannot say (the browser preview, a kind it does not play). */
async function lengthOf(path: string, kind: "audio" | "video"): Promise<number | null> {
  const url = fileUrl(path);
  if (!url || typeof document === "undefined") return null;
  const media = document.createElement(kind);
  try {
    return await new Promise<number | null>((resolve) => {
      const timer = setTimeout(() => resolve(null), PATIENCE);
      const end = (seconds: number | null) => {
        clearTimeout(timer);
        resolve(seconds);
      };
      media.onloadedmetadata = () => end(Number.isFinite(media.duration) && media.duration > 0 ? media.duration : null);
      media.onerror = () => end(null);
      media.preload = "metadata";
      media.src = url;
    });
  } finally {
    media.onloadedmetadata = null;
    media.onerror = null;
    media.removeAttribute("src");
  }
}

async function pictureStill(path: string, type: string, label: string, ctx: StillContext): Promise<Still> {
  const name = fileNameOf(path);
  let bytes: Uint8Array;
  try {
    bytes = await ctx.client.readAsset(path);
  } catch {
    ctx.signal?.throwIfAborted();
    return { title: name, description: "This picture could not be read." };
  }
  if (type === "image/svg+xml") bytes = bytesOf(cleanSvg(new TextDecoder().decode(bytes)));
  // A picture needs no caption that is only its file's name.
  return { title: "", description: label || stemOf(path), picture: { bytes, type, name } };
}

export async function stillOf(thing: Thing, ctx: StillContext): Promise<Still> {
  const path = thing.target?.to === "file" ? thing.target.path : thing.label;
  const extension = extensionOf(path);
  const title = fileNameOf(path);
  if (extension === "pdf") return pdfStill(path, thing, ctx);
  const type = pictureType(path);
  if (type) return pictureStill(path, type, thing.label === path ? "" : thing.label, ctx);
  if (SOUND.has(extension) || VIDEO.has(extension)) {
    const kind = SOUND.has(extension) ? "audio" : "video";
    const seconds = await lengthOf(path, kind);
    return { title, description: `${kind === "audio" ? "Sound" : "Video"}${seconds === null ? "" : `, ${lengthWords(seconds)}`}` };
  }
  return { title, description: KINDS[extension] ?? (extension ? `${extension.toUpperCase()} file` : "File") };
}
