// Pages as HTML that looks like the app's own. The web page, the PDF, the printer and the preview are all drawn from this.

import { escapeHtml, pageToHtml, type Block, type Target } from "@kastenflow/web-viewer/render";

import { readableDate } from "../../../lib/dates";
import type { Asset, ExportChoices, ExportDoc, ExportSet } from "../types";
import { pageCss } from "./css";
import { fontCss } from "./fonts";
import { marked, signsIn, signsToHtml } from "./marks";

export interface How {
  for: "web" | "paper";
  /** Where a picture is; as data in the page unless said otherwise. */
  address?(asset: Asset): string;
  /** Where another page of the export is, for pages that are files of their own; null when it is not in it. */
  page?(path: string, heading: string): string | null;
}

export interface DocumentParts {
  css: string;
  body: string;
  lang: string | null;
  title: string;
}

/** The text's width in the app, in CSS pixels: a picture is shown at most this wide, times its own scale. */
const COLUMN = 708;

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export const dataAddress = (asset: Asset): string => `data:${asset.type};base64,${base64(asset.bytes)}`;

/** The id of the heading that reads `heading`, on a page. */
export function headingId(blocks: readonly Block[], heading: string): string | null {
  const wanted = heading.trim().toLowerCase();
  for (const block of blocks) {
    if (block.type === "heading") {
      if (block.text.toLowerCase() === wanted) return block.id;
    } else {
      const inner = block.type === "columns" ? block.columns.flat() : block.type === "list" ? block.items.flatMap((i) => i.children) : "children" in block && block.type !== "paragraph" ? (block.children as Block[]) : [];
      const id = inner.length > 0 ? headingId(inner, heading) : null;
      if (id) return id;
    }
  }
  return null;
}

const langAttribute = (lang: string | null): string => (lang ? ` lang="${escapeHtml(lang)}"` : "");

function headOf(doc: ExportDoc, facts: boolean): string {
  const icon = doc.icon ? `<div class="head-icon" aria-hidden="true">${escapeHtml(doc.icon)}</div>` : "";
  const list = facts && doc.facts.length > 0 ? `<dl class="facts">${doc.facts.map((f) => `<div><dt>${escapeHtml(f.name)}</dt><dd>${escapeHtml(f.text)}</dd></div>`).join("")}</dl>` : "";
  return `<header class="head">${icon}<h1 class="title">${escapeHtml(doc.title)}</h1>${list}</header>`;
}

function commentsOf(doc: ExportDoc, ids: string, shown: Set<number>): string {
  if (doc.comments.length === 0) return "";
  const items = doc.comments.map((c, i) => {
    const n = i + 1;
    // What it is about, unless its number already stands beside the words.
    const about = c.quote ? `<span class="quoted">“${escapeHtml(c.quote)}”</span> ` : c.section ? `<span class="quoted">${escapeHtml(c.section)}</span>: ` : "";
    const by = [c.author, c.created ? readableDate(c.created) : ""].filter(Boolean).join(", ");
    const back = shown.has(n) ? ` <a class="back" href="#${ids}cr-${n}" aria-label="Back to the words">↩</a>` : "";
    return `<li id="${ids}c-${n}">${about}${escapeHtml(c.text).replace(/\n/g, "<br>")}${by ? ` <span class="by">· ${escapeHtml(by)}</span>` : ""}${back}</li>`;
  });
  return `<section class="comments"><h2>Comments</h2><ol>${items.join("")}</ol></section>`;
}

/** The pages as a tree of links, by how deep each sits. */
export function contentsHtml(docs: readonly ExportDoc[], address: (doc: ExportDoc) => string): string {
  let out = "";
  let depth = -1;
  for (const doc of docs) {
    // One that is deeper by more than one step hangs under the page before it all the same.
    const to = Math.min(doc.depth, depth + 1);
    if (to > depth) out += "<ul>";
    else out += "</li>" + "</ul></li>".repeat(depth - to);
    depth = to;
    out += `<li><a href="${escapeHtml(address(doc))}">${doc.icon ? `${escapeHtml(doc.icon)} ` : ""}${escapeHtml(doc.title)}</a>`;
  }
  return depth < 0 ? "" : `${out}</li>${"</ul></li>".repeat(depth)}</ul>`;
}

/** The colours of a language the app's highlighter knows, or null. Loaded only for a page with code. */
async function colours(set: ExportSet): Promise<((lang: string, text: string) => string | null) | undefined> {
  const holds = (blocks: readonly Block[]): boolean =>
    blocks.some((b) => (b.type === "code" && b.lang !== "") || (b.type === "columns" ? b.columns.some(holds) : b.type === "list" ? b.items.some((i) => holds(i.children)) : "children" in b && b.type !== "paragraph" && b.type !== "heading" && holds(b.children)));
  if (!set.docs.some((doc) => holds(doc.page.blocks))) return undefined;
  const { highlight } = await import("../../chat/markdown/highlight-code");
  return (lang, text) => highlight(lang, text)?.map((run) => (run.cls ? `<span class="${escapeHtml(run.cls)}">${escapeHtml(run.text)}</span>` : escapeHtml(run.text))).join("") ?? null;
}

/** The style `html` needs: the page's rules, the fonts its text uses, and KaTeX's when a formula is in it. */
export async function styleFor(html: string, theme: ExportChoices["theme"], kind: How["for"]): Promise<string> {
  const math = html.includes('class="katex') ? await (await import("./math")).mathCss(html) : "";
  return [await fontCss(html), math, pageCss(theme, kind)].filter(Boolean).join("\n");
}

/** Each page of `set` as an `<article>`. Several stand in one document, so the ids of each have its number in front. */
export async function articlesOf(set: ExportSet, choices: ExportChoices, how: How): Promise<string[]> {
  const { docs } = set;
  const many = docs.length > 1;
  const paper = how.for === "paper";
  const address = how.address ?? dataAddress;
  const numbers = new Map(docs.map((doc, i) => [doc.path, i + 1]));
  const idsOf = (path: string) => (many ? `d-${numbers.get(path)}-` : "");
  // One picture shown twice is written out once.
  const written = new Map<Asset, string>();
  const addressOf = (asset: Asset): string => {
    if (!written.has(asset)) written.set(asset, address(asset));
    return written.get(asset)!;
  };
  // A formula can come from a still as well as from the page's own text.
  const math = docs.some((doc) => doc.page.math) ? await import("./math") : null;
  await math?.readyToMeasure();
  const code = await colours(set);

  const hrefFrom = (from: ExportDoc) => (target: Target): string | null => {
    if (target.to === "web") return target.href;
    if (target.to !== "note") return null;
    const doc = docs.find((d) => d.path === target.path);
    if (doc) {
      const id = target.heading ? headingId(doc.page.blocks, target.heading) : null;
      if (id) return `#${idsOf(doc.path)}${id}`;
      return many ? `#d-${numbers.get(doc.path)}` : doc === from ? "#top" : null;
    }
    return how.page?.(target.path, target.heading ?? "") ?? null;
  };

  return docs.map((doc) => {
    const ids = idsOf(doc.path);
    const comments = choices.comments ? doc.comments : [];
    const html = pageToHtml(marked(doc.page, comments, paper), {
      href: hrefFrom(doc),
      src: (picture) => {
        const asset = picture.from === "vault" ? set.assets.get(picture.path) : undefined;
        return asset ? addressOf(asset) : null;
      },
      size: (picture, scale) => {
        const asset = picture.from === "vault" ? set.assets.get(picture.path) : undefined;
        if (!asset?.width || !asset.height) return null;
        const width = Math.min(asset.width, COLUMN) * scale;
        return { width, height: Math.max(1, (width * asset.height) / asset.width) };
      },
      ...(math ? { math: math.mathHtml } : {}),
      ...(code ? { code } : {}),
      ids,
      unfolded: paper,
      eager: paper,
      styled: true,
      dropRaw: true,
    });
    const foot = comments.length > 0 ? commentsOf(doc, ids, signsIn(html)) : "";
    return `<article class="doc" id="${many ? `d-${numbers.get(doc.path)}` : "top"}"${langAttribute(doc.lang)}>${headOf(doc, choices.facts)}<div class="body">${signsToHtml(html, ids)}</div>${foot}</article>`;
  });
}

/** The page or pages of `set` as one piece of HTML and the style it needs. Several come after a list of them, and on paper each begins a sheet. */
export async function documentParts(set: ExportSet, choices: ExportChoices, how: How): Promise<DocumentParts> {
  const { docs } = set;
  const articles = await articlesOf(set, choices, how);
  const contents = docs.length > 1 ? `<nav class="contents" aria-label="Contents"><h1 class="title">${escapeHtml(set.title)}</h1>${contentsHtml(docs, (doc) => `#d-${docs.indexOf(doc) + 1}`)}</nav>` : "";
  const body = `<div class="set">${contents}${articles.join("\n")}</div>`;
  return { css: await styleFor(body, choices.theme, how.for), body, lang: set.lang, title: set.title };
}
