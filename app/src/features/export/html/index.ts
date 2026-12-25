// A page as one file any browser opens, now and in ten years: its pictures, fonts and style are in it, nothing in it runs, and it asks
// the network for nothing. Several pages are a folder of such files with a list in front.

import { escapeHtml } from "@kastenflow/web-viewer/render";

import { freeName } from "../collect/assets";
import { fileStem } from "../names";
import type { ExportDoc, OutFile, Writer } from "../types";
import { articlesOf, contentsHtml, documentParts, headingId, styleFor } from "./document";

const TYPE = "text/html";
const file = (name: string, text: string, type = TYPE): OutFile => ({ name, bytes: new TextEncoder().encode(text), type });

/** What the page may load. A folder opened from a disk has no site of its own, so its files are named by `file:` as well. */
const ALONE = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'";
const IN_FOLDER = "default-src 'none'; style-src 'self' file: 'unsafe-inline'; img-src 'self' file:; font-src data:; base-uri 'none'; form-action 'none'";

interface Shell {
  title: string;
  lang: string | null;
  theme: "light" | "dark";
  policy: string;
  /** A `<style>` or a link to one. */
  style: string;
  body: string;
}

const shell = ({ title, lang, theme, policy, style, body }: Shell): string => `<!DOCTYPE html>
<html${lang ? ` lang="${escapeHtml(lang)}"` : ""}>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="${theme}">
<title>${escapeHtml(title)}</title>
${style}
</head>
<body>
${body}
</body>
</html>
`;

/** A title as a file's name in an address: small letters and hyphens. */
export function slugOf(title: string): string {
  const slug = title.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60).replace(/-+$/, "");
  return fileStem(slug, "page");
}

export const write: Writer = async (set, choices, job) => {
  const stem = fileStem(set.title);
  const { theme } = choices;
  job.progress?.({ doing: "Writing the page", done: 0, total: set.docs.length });
  if (set.docs.length === 1) {
    const { css, body, lang, title } = await documentParts(set, choices, { for: "web" });
    job.signal?.throwIfAborted();
    return { name: `${stem}.html`, files: [file(`${stem}.html`, shell({ title, lang, theme, policy: ALONE, style: `<style>\n${css}\n</style>`, body }))] };
  }

  const taken = new Set(["index.html", "assets"]);
  const names = new Map(set.docs.map((doc) => [doc.path, freeName(`${slugOf(doc.title)}.html`, taken)]));
  const byPath = new Map(set.docs.map((doc) => [doc.path, doc]));
  const linkTo = (doc: ExportDoc, heading = "") => {
    const id = heading ? headingId(doc.page.blocks, heading) : null;
    return `${encodeURIComponent(names.get(doc.path)!)}${id ? `#${id}` : ""}`;
  };
  const used = new Set<string>();
  const pages: { doc: ExportDoc; body: string }[] = [];
  for (const [i, doc] of set.docs.entries()) {
    job.signal?.throwIfAborted();
    const [article] = await articlesOf({ ...set, docs: [doc] }, choices, {
      for: "web",
      address: (asset) => {
        used.add(asset.name);
        return `assets/${encodeURIComponent(asset.name)}`;
      },
      page: (path, heading) => (byPath.has(path) ? linkTo(byPath.get(path)!, heading) : null),
    });
    const [before, after] = [set.docs[i - 1], set.docs[i + 1]];
    const list = `<nav class="steps top"><a href="index.html">← ${escapeHtml(set.title)}</a></nav>`;
    const steps = `<nav class="steps end" aria-label="Pages">${before ? `<a rel="prev" href="${linkTo(before)}">← ${escapeHtml(before.title)}</a>` : "<span></span>"}${after ? `<a rel="next" href="${linkTo(after)}">${escapeHtml(after.title)} →</a>` : ""}</nav>`;
    pages.push({ doc, body: `<div class="set">${list}${article}${steps}</div>` });
    job.progress?.({ doing: "Writing the pages", done: i + 1, total: set.docs.length });
  }
  const list = `<div class="set"><nav class="contents" aria-label="Pages"><h1 class="title">${escapeHtml(set.title)}</h1>${contentsHtml(set.docs, (doc) => linkTo(doc))}</nav></div>`;
  const css = await styleFor([list, ...pages.map((page) => page.body)].join("\n"), theme, "web");
  // The style is a file beside the pictures, whose names are all taken before it is given one.
  const sheet = freeName("page.css", new Set([...used].map((name) => name.toLowerCase())));
  const style = `<link rel="stylesheet" href="assets/${sheet}">`;
  const common = { theme, policy: IN_FOLDER, style };
  return {
    name: stem,
    files: [
      file("index.html", shell({ ...common, title: set.title, lang: set.lang, body: list })),
      ...pages.map(({ doc, body }) => file(names.get(doc.path)!, shell({ ...common, title: doc.title === set.title ? doc.title : `${doc.title} · ${set.title}`, lang: doc.lang ?? set.lang, body }))),
      file(`assets/${sheet}`, css, "text/css"),
      ...[...set.assets.values()].filter((asset) => used.has(asset.name)).map((asset) => ({ name: `assets/${asset.name}`, bytes: asset.bytes, type: asset.type })),
    ],
  };
};
