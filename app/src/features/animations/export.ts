// An animation on its way out of the vault: a picture for a page of the web, a document or a file, without its program. Only a web page
// that was asked to keep it alive takes the program and its numbers along, in a frame that is as sealed as the app's own.

import "./setup";

import { editAnimation, LIGHT, pngOf, standalonePage, stillIsFresh, stillOf, stillOnly, withLetters } from "@kasten-slides/animation";

import type { VaultClient } from "../../lib/vault/types";
import { openAnimation, type OpenAnimation } from "./use-animation";

/** The most pixels a picture is wide: some windows draw nothing on a larger canvas. */
const WIDEST = 4096;

/** What the core writes where no picture was drawn (`undrawn_still`): words for the person whose vault it is, not for others. */
const UNDRAWN = ">Not drawn yet</text>";
const FRAME = { width: 960, height: 540 };

/** A plain frame with the title, for an animation that has no picture. */
function titleStill(title: string, { width, height }: { width: number; height: number }): string {
  const words = title.length > 60 ? `${title.slice(0, 59)}…` : title;
  return `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" fill="none" stroke="#b9b5ae" stroke-width="2"/><text x="${width / 2}" y="${height / 2}" font-family="Inter, Helvetica, Arial, sans-serif" font-size="${Math.max(12, Math.round(height / 18))}" text-anchor="middle" dominant-baseline="middle" fill="#37352f">${escaped(words)}</text>`;
}

/** The title a file was named after, for one that is gone. */
const titleFrom = (path: string): string => (path.split("/").pop() ?? "").replace(/\.animation\.svg$/i, "").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()) || "Animation";

/** The animation at `path`, or null when its file is missing or cannot be read: an export goes on without it. */
const openOrNull = (client: VaultClient, path: string): Promise<OpenAnimation | null> => openAnimation(client, path).catch(() => null);

/** The inside of the still as the program draws it now. One nobody here has allowed is not run for a picture: it keeps the still it has. */
async function stillNow({ file, inputs, known }: OpenAnimation, signal?: AbortSignal): Promise<string> {
  const kept = file.still.trim() && !file.still.includes(UNDRAWN) ? file.still : titleStill(file.settings.title, file);
  if (!known || (await stillIsFresh(file))) return kept;
  try {
    return (await stillOf(file, { inputs, theme: LIGHT, signal })).still;
  } catch (error) {
    if (signal?.aborted) throw error;
    return kept;
  }
}

const pictureFile = async (open: OpenAnimation, still: string): Promise<string> => withLetters(stillOnly(still === open.file.still ? open.doc.text : editAnimation(open.doc.text, { still })));

/** The picture of one whose file is gone: its name in a plain frame. */
const missingFile = (path: string): Promise<string> => withLetters(`<svg xmlns="http://www.w3.org/2000/svg" width="${FRAME.width}" height="${FRAME.height}" viewBox="0 0 ${FRAME.width} ${FRAME.height}">${titleStill(titleFrom(path), FRAME)}</svg>`);

/** The still as an SVG file in light colours, with its letters in it and without the program. A missing file gives its name in a frame. */
export async function stillFile(client: VaultClient, path: string, signal?: AbortSignal): Promise<string> {
  const open = await openOrNull(client, path);
  if (!open) return missingFile(path);
  return pictureFile(open, await stillNow(open, signal));
}

/** The same as a PNG, for programs that show an SVG badly (Word). Twice the animation's own size unless `width` says otherwise. */
export async function stillPng(client: VaultClient, path: string, { width, signal }: { width?: number; signal?: AbortSignal } = {}): Promise<Uint8Array> {
  const open = await openOrNull(client, path);
  const size = open?.file ?? FRAME;
  const png = await pngOf(open ? await stillNow(open, signal) : titleStill(titleFrom(path), FRAME), size, width ?? widthOf(size));
  return new Uint8Array(await png.arrayBuffer());
}
export const widthOf = ({ width }: { width: number }): number => Math.max(width, Math.min(width * 2, WIDEST));

const escaped = (text: string): string => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const picture = (svg: string, words: string): string => `<img src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}" alt="${escaped(words)}" style="display:block;width:100%;height:auto">`;
const wordsOf = ({ file }: OpenAnimation): string => file.settings.description?.trim() || file.settings.title;

/**
 * The living animation as HTML. The still lies behind the frame, so a reader that runs no scripts, one that takes frames out, and paper
 * have it. The frame may run its own scripts and nothing else. Fails with the program's own fault when it does not run.
 */
export async function livingHtml(open: OpenAnimation, svg: string, signal?: AbortSignal): Promise<string> {
  const { file, inputs } = open;
  const page = await standalonePage(file, { inputs, theme: LIGHT, signal });
  return `<div class="kasten-animation" style="position:relative;max-width:${file.width}px;aspect-ratio:${file.width}/${file.height}"><style>@media print{.kasten-animation iframe{display:none}}</style>${picture(svg, wordsOf(open))}<iframe sandbox="allow-scripts" title="${escaped(file.settings.title)}" srcdoc="${escaped(page)}" style="position:absolute;inset:0;width:100%;height:100%;border:0;color-scheme:light"></iframe></div>`;
}

/** An animation in an exported web page: its still, or with `alive` the living one where its program is known here and runs. */
export async function animationHtml(client: VaultClient, path: string, { alive = false }: { alive?: boolean } = {}): Promise<string> {
  const open = await openOrNull(client, path);
  if (!open) return picture(await missingFile(path), titleFrom(path));
  const svg = await pictureFile(open, await stillNow(open));
  if (alive && open.known) {
    try {
      return await livingHtml(open, svg);
    } catch {
      // It does not run, so there is nothing to keep alive: the still says what it showed.
    }
  }
  return picture(svg, wordsOf(open));
}

/** A whole web page with one living animation, as large as the window lets it be. */
export async function webPage(client: VaultClient, path: string, signal?: AbortSignal): Promise<string> {
  const open = await openAnimation(client, path);
  const body = await livingHtml(open, await pictureFile(open, await stillNow(open, signal)), signal);
  signal?.throwIfAborted();
  const { title } = open.file.settings;
  const { width, height } = open.file;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped(title)}</title>
<style>
html { background: ${LIGHT.background}; color-scheme: light; }
body { display: grid; min-height: 100vh; margin: 0; place-items: center; }
.kasten-animation { width: min(100vw, calc(100vh * ${width} / ${height})); max-width: none !important; }
</style>
</head>
<body>
${body}
</body>
</html>
`;
}

/** Whether a page's Markdown shows an animation, so an export can offer to keep it alive. */
export const hasAnimation = (markdown: string): boolean => /\.animation\.svg(?![\w.])/i.test(markdown);
