// A page's tree as an HTML string, for pages that are published as plain
// files. Every text and every attribute is escaped here and nowhere else, no
// attribute can hold a script, and no style is written into the page unless
// the caller asks for the widths of columns: classes say what a thing is and
// the page's own style sheet draws it.

import { leadsTo, type Block, type Footnote, type Inline, type Page, type Picture, type Target } from "./tree";

export interface HtmlOptions {
  /** The address of a target in the published pages, or null to leave it as plain text. Web addresses are given too. */
  href?(target: Target): string | null;
  /** The address of a picture, or null to show its description instead. */
  src?(picture: Picture): string | null;
  /** A note shown in place, as HTML this renderer made; null shows a link (or plain text) to it. */
  embed?(target: Target, heading: string): string | null;
  /** A formula as HTML from a maths renderer the caller trusts; without it, the TeX is shown. */
  math?(tex: string, display: boolean): string;
  /** Code with its colours, as HTML the caller made from escaped text; null leaves it plain. */
  code?(lang: string, text: string): string | null;
  /** Every toggle and folded callout stands open, for paper. */
  unfolded?: boolean;
  /** Read pictures at once instead of when they come into view, for paper. */
  eager?: boolean;
  /** Write the widths a page gives its columns as styles. Leave it out where the page's policy takes no styles in the text. */
  styled?: boolean;
  /** Leave out HTML comments and tags the app does not draw. They are shown as text otherwise. */
  dropRaw?: boolean;
  /** Put in front of every id, so that a page shown inside another shares none with it. */
  ids?: string;
  /** How large a picture is shown, in CSS pixels; `scale` is what its page says. The browser keeps the room free until it is there. */
  size?(picture: Picture, scale: number): { w: number; h: number } | null;
}

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => ENTITIES[c]!);

/** An address fit for an attribute: http, https, mail, phone, or a plain relative one. Anything else, whoever gave it, is dropped. */
function address(value: string | null | undefined): string | null {
  if (!value) return null;
  // eslint-disable-next-line no-control-regex -- the characters a browser skips when it reads an address
  const seen = value.replace(/[\u0000-\u0020]+/g, "");
  if (/^(?:https?|mailto|tel):/i.test(seen)) return value;
  return /^(?:[a-z][a-z0-9+.-]*:|[\\/]{2})/i.test(seen) ? null : value;
}

/** An address fit for a picture: one of the above, or the picture itself, which only the caller's own `src` can have given. */
const pictureAddress = (value: string | null | undefined): string | null => (value && /^(?:data:image\/[a-z0-9.+-]+[;,]|blob:)/i.test(value) ? value : address(value));

const attribute = (name: string, value: string | null | undefined): string => (value ? ` ${name}="${escapeHtml(value)}"` : "");

const webHref = (target: Target) => (target.to === "web" ? target.href : null);

/** A column's share as a class, in steps of 5 percent: no style may be written into the page. */
const share = (width: number | undefined): string => (width === undefined ? "" : ` share-${Math.min(95, Math.max(5, Math.round(width / 5) * 5))}`);

export function pageToHtml(page: Page, options: HtmlOptions = {}): string {
  const ids = escapeHtml(options.ids ?? "");
  /** Footnotes named so far: the way back goes to the first place that names one. */
  const named = new Set<number>();
  const headings = new Map<string, string>();
  const lazy = options.eager ? "" : ' loading="lazy"';
  gather(page.blocks);
  const body = blocks(page.blocks);
  const notes = page.footnotes.length > 0 ? `<section class="footnotes"><ol>${page.footnotes.map(footnote).join("")}</ol></section>` : "";
  return body + notes;

  /** Headings by their text, for links to one on this page. */
  function gather(list: readonly Block[]): void {
    for (const block of list) {
      if (block.type === "heading" && !headings.has(block.text.toLowerCase())) headings.set(block.text.toLowerCase(), block.id);
      else if ("children" in block && block.type !== "paragraph") gather(block.children as Block[]);
      else if (block.type === "columns") block.columns.forEach(gather);
    }
  }

  function hrefOf(to: Target): string | null {
    const target = leadsTo(to);
    if (target.to === "heading") {
      const id = headings.get(target.heading.trim().toLowerCase());
      return id ? `#${options.ids ?? ""}${id}` : null;
    }
    return address(options.href ? options.href(target) : webHref(target));
  }

  function anchor(target: Target, inner: string, className = "", title?: string): string {
    const href = hrefOf(target);
    if (!href) return className ? `<span${attribute("class", className)}>${inner}</span>` : inner;
    const away = target.to === "web" ? ' rel="noopener noreferrer nofollow"' : "";
    return `<a${attribute("class", className)} href="${escapeHtml(href)}"${attribute("title", title)}${away}>${inner}</a>`;
  }

  function image(picture: Picture, alt: string, title?: string, scale = 1): string {
    const src = pictureAddress(options.src?.(picture));
    const size = src ? options.size?.(picture, scale) : null;
    const room = size ? ` width="${Math.round(size.w)}" height="${Math.round(size.h)}"` : "";
    if (src) return `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}"${attribute("title", title)}${room}${lazy}>`;
    const label = escapeHtml(alt || title || "Picture");
    return picture.from === "web" ? anchor({ to: "web", href: picture.href }, label, "picture") : `<span class="picture">${label}</span>`;
  }

  function text(nodes: readonly Inline[]): string {
    return nodes.map(inline).join("");
  }

  function inline(node: Inline): string {
    switch (node.type) {
      case "text":
        return escapeHtml(node.text);
      case "strong":
      case "em":
      case "del":
      case "u":
        return `<${node.type}>${text(node.children)}</${node.type}>`;
      case "color":
        return `<span class="${node.on === "text" ? "color" : "background"}-${node.color}">${text(node.children)}</span>`;
      case "code":
        return `<code>${escapeHtml(node.text)}</code>`;
      case "math":
        return formula(node.tex, false);
      case "break":
        return "<br>";
      case "link":
        return anchor(node.target, text(node.children), "", node.title);
      case "mention":
        return anchor(node.target, escapeHtml(node.label), "mention");
      case "picture":
        return image(node.picture, node.alt, node.title);
      case "footnote": {
        const from = named.has(node.n) ? "" : ` id="${ids}fnref-${node.n}"`;
        named.add(node.n);
        return `<sup class="footnote"${from}><a href="#${ids}fn-${node.n}">${node.n}</a></sup>`;
      }
      case "cite":
        return `<span class="cite"${attribute("title", node.works.map((w) => w.title ?? w.key).join("; "))}>${escapeHtml(node.label)}</span>`;
      case "raw":
        return options.dropRaw ? "" : `<span class="raw">${escapeHtml(node.text)}</span>`;
    }
  }

  function formula(tex: string, display: boolean): string {
    const inner = options.math ? options.math(tex, display) : `<code>${escapeHtml(tex)}</code>`;
    return display ? `<div class="math">${inner}</div>` : `<span class="math">${inner}</span>`;
  }

  function blocks(list: readonly Block[]): string {
    return list.map(block).join("\n");
  }

  function block(node: Block): string {
    switch (node.type) {
      case "paragraph":
        return `<p>${node.children.length > 0 ? text(node.children) : "<br>"}</p>`;
      case "heading":
        return `<h${node.level} id="${ids}${node.id}">${text(node.children)}</h${node.level}>`;
      case "list": {
        const tag = node.ordered ? "ol" : "ul";
        const start = node.ordered && node.start !== 1 ? ` start="${Math.trunc(node.start)}"` : "";
        const items = node.items.map((item) => {
          const task = item.checked === undefined ? "" : `<input type="checkbox" disabled${item.checked ? " checked" : ""}> `;
          // A tight list's one-line items stand without a paragraph's space round them.
          const [first, ...rest] = item.children;
          const body = !node.loose && first?.type === "paragraph" ? text(first.children) + (rest.length > 0 ? `\n${blocks(rest)}` : "") : blocks(item.children);
          return `<li${item.checked === undefined ? "" : ' class="task"'}>${task}${body}</li>`;
        });
        return `<${tag}${start}>${items.join("")}</${tag}>`;
      }
      case "quote":
        return `<blockquote>${blocks(node.children)}</blockquote>`;
      case "callout": {
        const title = node.title.length > 0 ? text(node.title) : escapeHtml(node.callout.label);
        const head = `<span class="callout-icon">${escapeHtml(node.callout.icon)}</span> ${title}`;
        const name = `callout callout-${node.callout.tone}`;
        if (!node.fold) return `<div class="${name}"><p class="callout-title">${head}</p>${blocks(node.children)}</div>`;
        return `<details class="${name}"${node.fold === "open" || options.unfolded ? " open" : ""}><summary class="callout-title">${head}</summary>${blocks(node.children)}</details>`;
      }
      case "toggle":
        return `<details class="toggle"${node.open || options.unfolded ? " open" : ""}><summary>${text(node.summary)}</summary>${blocks(node.children)}</details>`;
      case "columns":
        return `<div class="columns columns-${node.columns.length}">${node.columns.map((column, i) => `<div class="column${share(node.widths[i])}"${options.styled && node.widths[i] ? ` style="flex-grow:${Number(node.widths[i].toFixed(2))}"` : ""}>${blocks(column)}</div>`).join("")}</div>`;
      case "code":
        return `<pre${attribute("data-lang", node.lang)}><code>${options.code?.(node.lang, node.text) ?? escapeHtml(node.text)}</code></pre>`;
      case "math":
        return formula(node.tex, true);
      case "rule":
        return "<hr>";
      case "table": {
        const cell = (tag: "th" | "td") => (children: Inline[], i: number) => `<${tag}${node.align[i] ? ` class="align-${node.align[i]}"` : ""}>${text(children)}</${tag}>`;
        const rows = node.rows.map((row) => `<tr>${row.map(cell("td")).join("")}</tr>`).join("");
        return `<div class="table"><table><thead><tr>${node.head.map(cell("th")).join("")}</tr></thead><tbody>${rows}</tbody></table></div>`;
      }
      case "page":
        return `<p class="page">${anchor(node.target, escapeHtml(node.label), "mention")}</p>`;
      case "embed":
        return options.embed?.(node.target, node.heading) ?? `<p class="page">${anchor(node.target, escapeHtml(node.label), "mention")}</p>`;
      case "bookmark":
        return `<p class="bookmark">${anchor({ to: "web", href: node.href }, `${escapeHtml(node.title)} <span class="site">${escapeHtml(node.site)}</span>`)}</p>`;
      case "figure":
        return `<figure>${image(node.picture, node.alt || node.caption, undefined, node.scale)}${node.caption ? `<figcaption>${escapeHtml(node.caption)}</figcaption>` : ""}</figure>`;
      case "raw":
        // What is no HTML is words of the page, whatever kept them from being read.
        return options.dropRaw && /^\s*</.test(node.text) ? "" : `<pre class="raw">${escapeHtml(node.text)}</pre>`;
    }
  }

  function footnote(note: Footnote): string {
    // The way back stands at the end of the note's last line; paper has none to press.
    const back = named.has(note.n) && !options.unfolded ? ` <a class="footnote-back" href="#${ids}fnref-${note.n}" title="Back to the text">↩</a>` : "";
    const inner = blocks(note.children);
    const body = inner.endsWith("</p>") ? `${inner.slice(0, -4)}${back}</p>` : inner + back;
    return `<li id="${ids}fn-${note.n}" value="${note.n}">${body}</li>`;
  }
}
