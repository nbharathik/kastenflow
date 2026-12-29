// A diagram in a page: the picture kept beside its source, else one the app draws from the source, else the words in its boxes.

import { sizeOfSvg } from "../../diagrams/picture";
import { useDiagramEditor } from "../../diagrams/editor";
import { useDiagramHost } from "../../diagrams/host-store";
import { sourceOf, titleOfPath } from "../../diagrams/names";
import { cleanSvg } from "../clean-svg";
import { fileStem } from "../names";
import { redrawn, svgSize } from "../pictures";
import type { Asset, Still } from "../types";
import { bullets, bytesOf, missing, said } from "./parts";
import type { StillContext, Thing } from "./registry";

const SCALE = 3;

/**
 * The SVG as a picture every file can hold. The diagram editor writes labels as HTML inside the SVG, which only a browser shows, so such
 * a picture is drawn as pixels: by the window, else by the editor when it is installed. Where neither can, the SVG goes as it is.
 */
async function pictureOf(svg: string, path: string, name: string): Promise<Asset> {
  const clean = cleanSvg(svg);
  const size = svgSize(clean);
  const asset: Asset = { bytes: bytesOf(clean), type: "image/svg+xml", name: `${name}.svg`, ...(size ?? {}) };
  if (!/<foreignObject\b/i.test(clean)) return asset;
  const pixels = await redrawn(asset, "image/png", SCALE);
  if (pixels) return pixels;
  if (!useDiagramEditor.getState().info?.installed) return asset;
  try {
    const bytes = await useDiagramHost.getState().renderPng(path, SCALE);
    const own = size ?? sizeOfSvg(svg);
    return { bytes, type: "image/png", name: `${name}.png`, ...(own ? { width: "w" in own ? own.w : own.width, height: "h" in own ? own.h : own.height } : {}), scale: SCALE };
  } catch {
    return asset;
  }
}

/** The words in a diagram's boxes and on its lines, in the order of the file; nothing for a source that is packed. */
export function labelsOf(xml: string): string[] {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const texts = Array.from(doc.querySelectorAll("[value], [label]"), (cell) => {
    // A label may be HTML: only its text is wanted, and a parsed document runs nothing.
    const label = (cell.getAttribute("value") ?? cell.getAttribute("label") ?? "").replace(/<(?:br|\/p|\/div)\b[^>]*>/gi, " ");
    return (new DOMParser().parseFromString(label, "text/html").body.textContent ?? "").replace(/\s+/g, " ").trim();
  });
  return [...new Set(texts.filter(Boolean))];
}

export async function stillOf(thing: Thing, ctx: StillContext): Promise<Still> {
  const path = sourceOf(thing.target?.to === "file" ? thing.target.path : "");
  const title = titleOfPath(path || thing.label);
  const description = `A diagram called “${title}”.`;
  // A picture on its own, whose source is gone or was never there, is still the diagram.
  const kept = await ctx.client.diagramPreview(path).catch(() => null);
  if (kept) return { title, description, picture: await pictureOf(kept, path, fileStem(title)) };
  let xml: string;
  try {
    xml = (await ctx.client.diagram(path)).xml;
  } catch (err) {
    if (!(await ctx.client.diagrams()).some((d) => d.path === path)) return missing("diagram", title);
    throw err;
  }
  const draft = await ctx.client.diagramDraftSvg(xml).catch(() => null);
  if (draft) return { title, description, picture: await pictureOf(draft, path, fileStem(title)) };
  const labels = labelsOf(xml);
  return labels.length > 0 ? { title, description, blocks: [bullets(labels.map((label) => [said(label)]))] } : { title, description: `A diagram called “${title}”. It has no picture yet: open it once to draw it.` };
}
