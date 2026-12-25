// One finished page: the whole HTML document, with the policy that keeps it
// from running anything or asking anybody for anything.

import { escapeHtml } from "@kastenflow/web-viewer/render";

import type { SourcePage } from "../types";
import type { Entry } from "./outline";
import type { SitePicture } from "./pictures";
import { relative } from "./resolve";

export const POLICY = "default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'";
/** The preview holds its style and pictures itself, and may ask for nothing at all. */
export const PREVIEW_POLICY = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'";

/** A page in the list of its project's pages. */
export interface Branch {
  title: string;
  icon: string | null;
  address: string;
  children: Branch[];
}

export interface Document {
  title: string;
  /** From the site's root. */
  address: string;
  icon: string | null;
  cover: { name: string } | { picture: SitePicture } | null;
  description: string;
  /** The picture a shared link shows. */
  card: SitePicture | null;
  siteUrl: string | null;
  listed: boolean;
  outline: Entry[];
  /** The page's own HTML. */
  body: string;
  /** The pages it goes out with, the first at the root; null for a page by itself. */
  tree: Branch | null;
  wide?: boolean;
  /** The code of the language it is written in, when it says one. */
  language?: string | null;
}

const attr = (value: string) => escapeHtml(value);

/** An emoji; the app's own line icons are drawings, which stay out. */
export function iconOf(icon: string | null): string | null {
  const text = icon?.trim() ?? "";
  return text && text.length <= 16 && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(text) ? text : null;
}

const withIcon = (icon: string | null, title: string) => {
  const shown = iconOf(icon);
  return `${shown ? `<span class="icon" aria-hidden="true">${escapeHtml(shown)}</span>` : ""}<span>${escapeHtml(title)}</span>`;
};

/** The pages one after the other, as the list shows them. */
export function inOrder(tree: Branch): Branch[] {
  return [tree, ...tree.children.flatMap(inOrder)];
}

/** The project's pages, each under its parent. The first page is the root; a page whose parent is not there, or that would be its own, stands under it. */
export function treeOf(pages: readonly SourcePage[], addressOf: (page: SourcePage) => string): Branch | null {
  const [first] = pages;
  if (!first || pages.length < 2) return null;
  const branches = new Map(pages.map((p) => [p.path, { title: p.title, icon: p.icon, address: addressOf(p), children: [] as Branch[] }]));
  const parents = new Map(pages.map((p) => [p.path, p.parent]));
  const root = branches.get(first.path)!;
  for (const page of pages.slice(1)) {
    const seen = new Set([page.path]);
    let up = page.parent;
    while (up && branches.has(up) && !seen.has(up)) {
      seen.add(up);
      up = parents.get(up) ?? null;
    }
    const inRing = up !== null && up !== undefined && seen.has(up);
    const parent = page.parent && !inRing ? branches.get(page.parent) : undefined;
    (parent ?? root).children.push(branches.get(page.path)!);
  }
  return root;
}

export function documentOf(doc: Document): string {
  const to = (path: string) => attr(relative(doc.address, path));
  const order = doc.tree ? inOrder(doc.tree) : [];
  const at = order.findIndex((b) => b.address === doc.address);
  const before = at > 0 ? order[at - 1] : undefined;
  const after = at >= 0 ? order[at + 1] : undefined;
  const root = doc.tree;
  const over = root && at > 0 ? parentOf(root, doc.address) : null;

  const contents = doc.outline.map((e) => `<li class="in-${e.depth}"><a href="#${attr(e.id)}">${escapeHtml(e.text)}</a></li>`).join("");
  const branch = (b: Branch): string =>
    `<li><a href="${to(b.address)}"${b.address === doc.address ? ' aria-current="page"' : ""}>${withIcon(b.icon, b.title)}</a>${b.children.length > 0 ? `<ul>${b.children.map(branch).join("")}</ul>` : ""}</li>`;

  const head = [
    // The page's name and the way to the list of pages, where that list is not beside the text.
    root ? `<header class="top"><a class="home" href="${to(root.address)}">${withIcon(root.icon, root.title)}</a><a class="to-pages" href="#pages">All pages</a></header>` : "",
    coverOf(doc, to),
  ];
  const title = [
    iconOf(doc.icon) ? `<p class="page-icon" aria-hidden="true">${escapeHtml(iconOf(doc.icon)!)}</p>` : "",
    over && over !== root ? `<p class="over"><a href="${to(over.address)}">${escapeHtml(over.title)}</a></p>` : "",
    `<h1>${escapeHtml(doc.title)}</h1>`,
  ];
  const step = (b: Branch | undefined, name: string, word: string) => (b ? `<a class="${name}" href="${to(b.address)}"><small>${word}</small><span>${escapeHtml(b.title)}</span></a>` : "");
  const classes = [root ? "has-pages" : "", contents ? "has-outline" : "", doc.wide ? "is-wide" : "", doc.cover ? "has-cover" : ""].filter(Boolean).join(" ");

  return html(doc, `${to("look/site.css")}`, [
    `<body${classes ? ` class="${classes}"` : ""}>`,
    `<a class="skip" href="#text">Skip to the text</a>`,
    ...head,
    `<div class="sheet">`,
    `<main id="text">`,
    `<article>`,
    `<header class="head">${title.join("")}</header>`,
    contents ? `<details class="contents"><summary>On this page</summary><ul>${contents}</ul></details>` : "",
    `<div class="body">`,
    doc.body,
    `</div>`,
    `</article>`,
    before || after ? `<nav class="around" aria-label="Previous and next page">${step(before, "before", "Previous")}${step(after, "after", "Next")}</nav>` : "",
    `</main>`,
    contents ? `<nav class="outline" aria-label="On this page"><p>On this page</p><ul>${contents}</ul></nav>` : "",
    root ? `<nav class="pages" id="pages" aria-label="Pages"><p><a href="${to(root.address)}"${at === 0 ? ' aria-current="page"' : ""}>${withIcon(root.icon, root.title)}</a></p><ul>${root.children.map(branch).join("")}</ul></nav>` : "",
    `</div>`,
    `</body>`,
  ]);
}

function coverOf(doc: Document, to: (path: string) => string): string {
  if (!doc.cover) return "";
  if ("name" in doc.cover) return `<div class="cover cover-${attr(doc.cover.name)}"></div>`;
  return `<img class="cover" src="${to(doc.cover.picture.file.path)}" alt="">`;
}

function parentOf(tree: Branch, address: string): Branch | null {
  for (const child of tree.children) {
    if (child.address === address) return tree;
    const found = parentOf(child, address);
    if (found) return found;
  }
  return null;
}

function html(doc: Pick<Document, "title" | "description" | "card" | "siteUrl" | "listed" | "language">, style: string, body: string[]): string {
  const title = attr(doc.title);
  const picture = doc.siteUrl && doc.card ? attr(doc.siteUrl + doc.card.file.path) : null;
  const size = doc.card?.size;
  return `${[
    "<!DOCTYPE html>",
    doc.language ? `<html lang="${attr(doc.language)}">` : "<html>",
    "<head>",
    `<meta charset="utf-8">`,
    `<meta http-equiv="Content-Security-Policy" content="${POLICY}">`,
    `<meta name="viewport" content="width=device-width, initial-scale=1">`,
    `<title>${title}</title>`,
    doc.description ? `<meta name="description" content="${attr(doc.description)}">` : "",
    `<meta name="referrer" content="no-referrer">`,
    doc.listed ? "" : `<meta name="robots" content="noindex">`,
    `<meta name="color-scheme" content="light dark">`,
    `<meta property="og:type" content="article">`,
    `<meta property="og:title" content="${title}">`,
    doc.description ? `<meta property="og:description" content="${attr(doc.description)}">` : "",
    picture ? `<meta property="og:image" content="${picture}">` : "",
    picture && size ? `<meta property="og:image:width" content="${Math.round(size.w)}">\n<meta property="og:image:height" content="${Math.round(size.h)}">` : "",
    `<meta name="twitter:card" content="${picture ? "summary_large_image" : "summary"}">`,
    `<link rel="stylesheet" href="${style}">`,
    "</head>",
    ...body,
    "</html>",
  ]
    .filter(Boolean)
    .join("\n")
    // No page holds this character, and the app sends none that does.
    .replaceAll("\0", "")}\n`;
}

/** A page of the site that says one thing: its first page, which names nothing that is published, and the one for a wrong address. */
export function plainDocument(title: string, words: string, style: string): string {
  return html({ title, description: "", card: null, siteUrl: null, listed: false }, attr(style), [
    `<body class="says">`,
    `<main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(words)}</p></main>`,
    "</body>",
  ]);
}

/**
 * A finished page as one text that asks for nothing: style and pictures stand
 * in it, and its links have no address, so nothing in the frame leads away.
 * Every quote and bracket of a text or an attribute is escaped in it, so the
 * tags can be found by their form.
 */
export function selfContained(page: string, style: string, dataOf: (src: string) => string | null): string {
  return page
    .replace(POLICY, PREVIEW_POLICY)
    .replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${style}</style>`)
    .replace(/<meta property="og:image[^>]*>\n?/g, "")
    .replace(/<a\b([^>]*?) href="[^"]*"/g, "<a$1")
    .replace(/<img\b([^>]*?) src="([^"]*)"/g, (_, rest: string, src: string) => {
      const data = dataOf(src);
      return data ? `<img${rest} src="${data}"` : `<img${rest}`;
    });
}
