// A page's tree with everything taken out that may not leave the vault: links
// to pages that are not published become their words, comments and HTML go,
// and so does whatever cannot be shown in place. What was changed is written
// down for the preview.

import { plainText, siteOf, type Block, type Inline, type Item, type Page, type Picture, type Target } from "@kastenflow/web-viewer/render";

import { lastPart } from "./resolve";

export interface Cleaned {
  page: Page;
  /** The words of links that became plain text. */
  plain: string[];
  /** What was left out, in words. */
  dropped: string[];
}

export interface Asked {
  /** Whether the picture at this path goes out. */
  shows(path: string): boolean;
  /** Whether the page at this path goes out now, so that it can be shown inside another. */
  within(path: string): boolean;
}

/** Properties at the top of a text, as a page inside a page may bring them. */
const PROPERTIES = /^\uFEFF?---[ \t]*\r?\n(?:[ \t]*(?:#.*|- .*|[\w "'-]+:(?:\s.*)?)?\r?\n)+?---[ \t]*(?:\r?\n|$)/;

/** The text without properties at its top, and whether there were some. */
export function withoutProperties(body: string): { body: string; had: boolean } {
  const found = PROPERTIES.exec(body);
  return found ? { body: body.slice(found[0].length), had: true } : { body: body.replace(/^\uFEFF/, ""), had: false };
}

/** The vault pictures a page shows. A diagram is shown by the picture kept beside it. */
export function picturesIn(page: Page): Set<string> {
  const paths = new Set<string>();
  const look = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(look);
    if (value === null || typeof value !== "object") return;
    const node = value as { type?: string; picture?: Picture; target?: Target; embed?: unknown };
    if (node.picture?.from === "vault" && node.picture.path) paths.add(node.picture.path);
    if (node.type === "embed" || (node.type === "mention" && node.embed)) {
      const path = node.target && pictureOfFile(node.target);
      if (path) paths.add(path);
    }
    Object.values(value).forEach(look);
  };
  look(page.blocks);
  look(page.footnotes);
  return paths;
}

function pictureOfFile(target: Target): string | null {
  if (target.to !== "file" || !target.path) return null;
  return target.kind === "picture" ? target.path : target.kind === "diagram" ? `${target.path}.svg` : null;
}

const nameOf = (path: string) => (path.split("/").pop() ?? path).toLowerCase();

/** Letters and digits only, as a file's name keeps them when it comes into the vault. */
const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
/** A file's name is cut when it comes into the vault; one shorter than this was not. */
const CUT_FROM = 40;

/** Words under a picture, unless they are only the name of its file or the size the editor keeps there. */
function described(alt: string, path: string): string {
  const words = alt.trim();
  const name = nameOf(path);
  const isName = [name, name.replace(/\.[^.]+$/, ""), name.replace(/(?:\.[^.]+){1,2}$/, "")].includes(words.toLowerCase());
  return isName || /^\d+(?:\.\d+)?(?:x\d+)?$/.test(words) || /^\S+\.(?:png|jpe?g|gif|webp|avif|svg|bmp|heic)$/i.test(words) ? "" : words;
}

/** The description that is not seen on the page, so a file's name in it would go out unnoticed: also the name the file had before it came into the vault ("Scan of Sam" for `scan-of-sam-2.png`). */
function unseen(alt: string, path: string): string {
  const words = described(alt, path);
  const stem = nameOf(path).replace(/(?:\.drawio)?\.[^.]+$/, "");
  const said = letters(words);
  if (/\.(?:png|jpe?g|gif|webp|avif|svg|bmp|heic)$/i.test(words)) return "";
  const names = [letters(stem), letters(stem.replace(/-\d+$/, ""))].filter(Boolean);
  return names.some((name) => said === name || (name.length >= CUT_FROM && said.startsWith(name))) ? "" : words;
}

/** A formula without its comments (`% …`), which nobody sees in the page. */
const withoutComments = (tex: string) => tex.replace(/((?:^|[^\\])(?:\\\\)*)%.*$/gm, "$1");

const FILES: Record<string, string> = { deck: "The deck", board: "The whiteboard", diagram: "The diagram", database: "The table", pdf: "The PDF", picture: "The picture", latex: "The LaTeX file", other: "The file" };
const COMMENT = /^\s*<!--/;

/** Things said once with their number, in the order they were met. */
class Tally {
  private readonly counts = new Map<string, number>();
  add(what: string): void {
    this.counts.set(what, (this.counts.get(what) ?? 0) + 1);
  }
  said(): string[] {
    return [...this.counts].map(([what, n]) => (n > 1 ? `${what} (${n})` : what));
  }
}

export function clean(page: Page, ask: Asked): Cleaned {
  const plain: string[] = [];
  const dropped = new Tally();
  const headings = new Set<string>();
  gather(page.blocks);
  const cleaned: Page = {
    math: page.math,
    blocks: blocks(page.blocks),
    footnotes: page.footnotes.map((note) => ({ ...note, children: blocks(note.children) })),
  };
  return { page: cleaned, plain, dropped: dropped.said() };

  function gather(list: readonly Block[]): void {
    for (const block of list) {
      if (block.type === "heading") headings.add(block.text.trim().toLowerCase());
      else if (block.type === "columns") block.columns.forEach(gather);
      else if (block.type === "quote" || block.type === "callout" || block.type === "toggle") gather(block.children);
    }
  }

  /** Whether the target is a place on the site or the web. */
  function leads(target: Target): boolean {
    return target.to === "web" || target.to === "note" || (target.to === "heading" && headings.has(target.heading.trim().toLowerCase()));
  }

  function asWords(words: string): Inline[] {
    const text = words.trim();
    if (text) plain.push(text);
    return text ? [{ type: "text", text }] : [];
  }

  function markup(html: string): void {
    if (COMMENT.test(html)) dropped.add("Hidden comments");
    else if (/<script/i.test(html)) dropped.add("A script");
    else if (/<(?:iframe|object|embed)/i.test(html)) dropped.add("A page or program from another site");
    // A closing tag belongs to one that was counted.
    else if (!/^\s*<\//.test(html)) dropped.add(/^\s*</.test(html) ? "HTML that a published page does not draw" : "Text nested too deep to be drawn");
  }

  function embedded(target: Target, label: string): void {
    if (target.to === "file" && target.kind === "picture") dropped.add("Pictures that are not in the vault");
    else if (target.to === "file") dropped.add(`${FILES[target.kind] ?? "The file"} “${target.title}”`);
    else dropped.add(`“${label}”, shown in place: that page is not published`);
  }

  /** A vault picture that goes out, as it may be shown; null when it stays here, which is then said. */
  function picture(found: Picture): Picture | null {
    if (found.from === "vault" && ask.shows(found.path)) return found;
    if (found.from === "web") {
      dropped.add("Pictures on another site, shown as links");
      return found;
    }
    // One that could not be read is told of by whoever read it.
    if (found.from === "nowhere" || !found.path) dropped.add("Pictures that are not in the vault");
    return null;
  }

  function inline(nodes: readonly Inline[]): Inline[] {
    return nodes.flatMap(one);
  }

  function one(node: Inline): Inline[] {
    switch (node.type) {
      case "text":
        return marked(node.text);
      case "strong":
      case "em":
      case "del":
      case "u":
      case "color": {
        const children = inline(node.children);
        return children.length > 0 ? [{ ...node, children }] : [];
      }
      case "link": {
        const only = node.children.length === 1 ? node.children[0]! : null;
        // A link without words reads as its address, which for a page of the vault is its path.
        const bare = node.target.to !== "web" && only?.type === "text" && isAddress(only.text, node.target);
        const children: Inline[] = bare ? [{ type: "text", text: node.target.to === "note" ? node.target.title : lastPart(only.text) }] : inline(node.children);
        if (leads(node.target)) {
          // A link whose picture stays here still has to be seen.
          if (children.length === 0 && node.children.length > 0) children.push({ type: "text", text: nameFor(node.target) });
          // A title is only kept on a link to the web: on others it may be a path.
          const { title, ...link } = node;
          return [{ ...link, ...(title && node.target.to === "web" ? { title } : {}), children }];
        }
        const words = plainText(children).trim();
        if (words) plain.push(words);
        return children;
      }
      case "mention": {
        const path = node.embed ? pictureOfFile(node.target) : null;
        if (path && ask.shows(path)) return [{ type: "picture", picture: { from: "vault", path }, alt: altOf(node.target, node.label, path) }];
        if (leads(node.target)) return [node.embed ? { type: "mention", target: node.target, label: node.label } : node];
        if (!node.embed || node.target.to === "heading") return asWords(node.label);
        if (!path) embedded(node.target, node.label);
        return [];
      }
      case "picture": {
        const shown = picture(node.picture);
        if (!shown) return [];
        const path = shown.from === "vault" ? shown.path : "";
        const { title, ...rest } = node;
        const words = described(title ?? "", path);
        return [{ ...rest, picture: shown, alt: unseen(node.alt, path), ...(words ? { title: words } : {}) }];
      }
      case "math":
        return [{ ...node, tex: formula(node.tex) }];
      case "raw":
        markup(node.text);
        return [];
      default:
        return [node];
    }
  }

  function formula(tex: string): string {
    const bare = withoutComments(tex);
    if (bare !== tex) dropped.add("Hidden comments");
    return bare;
  }

  function altOf(target: Target, label: string, path: string): string {
    const own = target.to === "file" && label === target.title ? "" : unseen(label, path);
    return own || (target.to === "file" && target.kind === "diagram" ? "Diagram" : "");
  }

  function blocks(list: readonly Block[]): Block[] {
    return list.flatMap(block);
  }

  function block(node: Block): Block[] {
    switch (node.type) {
      case "paragraph": {
        const children = inline(node.children);
        // An empty line the person left stays; one that is empty now goes.
        return node.children.length > 0 && !plainText(children).trim() && !children.some((c) => c.type === "picture" || c.type === "footnote") ? [] : [{ ...node, children: trimmed(children) }];
      }
      case "heading": {
        const children = trimmed(inline(node.children));
        return children.length > 0 ? [{ ...node, children, text: plainText(children).trim() }] : [];
      }
      case "list": {
        const items = node.items.flatMap((item): Item[] => {
          const children = blocks(item.children);
          return children.length === 0 && item.children.length > 0 ? [] : [{ ...item, children }];
        });
        return items.length > 0 ? [{ ...node, items }] : [];
      }
      case "quote":
        return [{ ...node, children: blocks(node.children) }];
      case "callout":
        return [{ ...node, title: inline(node.title), children: blocks(node.children) }];
      case "toggle":
        return [{ ...node, summary: inline(node.summary), children: blocks(node.children) }];
      case "columns":
        return [{ ...node, columns: node.columns.map(blocks) }];
      case "table":
        return [{ ...node, head: node.head.map(inline), rows: node.rows.map((row) => row.map(inline)) }];
      case "page": {
        if (leads(node.target)) return [node];
        const children = asWords(node.label);
        return children.length > 0 ? [{ type: "paragraph", children }] : [];
      }
      case "embed": {
        const path = pictureOfFile(node.target);
        if (path && ask.shows(path)) return [{ type: "figure", picture: { from: "vault", path }, alt: altOf(node.target, node.label, path), caption: "", scale: 1 }];
        if (node.target.to === "note") return [ask.within(node.target.path) ? node : { type: "page", target: node.target, label: node.label }];
        if (!path) embedded(node.target, node.label);
        return [];
      }
      case "figure": {
        const shown = picture(node.picture);
        if (!shown) return [];
        const path = shown.from === "vault" ? shown.path : "";
        return [{ ...node, picture: shown, alt: unseen(node.alt, path), caption: described(node.caption, path) }];
      }
      case "math":
        return [{ ...node, tex: formula(node.tex) }];
      case "code":
        // A widget that can be read is words by now. Of any other only the lines behind it are left, which the page never showed.
        if (node.lang.toLowerCase() !== "widget") return [node];
        dropped.add("A widget that cannot be read");
        return [];
      case "raw":
        markup(node.text);
        return [];
      default:
        return [node];
    }
  }
}

/** What a link reads that has no words of its own. */
function nameFor(target: Target): string {
  if (target.to === "web") return siteOf(target.href) || target.href.replace(/^[a-z]+:/i, "");
  return "title" in target ? target.title : target.to === "heading" ? target.heading : "";
}

/** Whether a link's words are only its address. */
function isAddress(words: string, target: Target): boolean {
  if (target.to === "nowhere") return words.trim() === target.title.trim();
  return target.to === "note" && /\.(?:md|markdown)(?:#.*)?$|^kasten:/i.test(words.trim());
}

/** No space at a line's end, where something was taken out. */
function trimmed(nodes: Inline[]): Inline[] {
  const last = nodes[nodes.length - 1];
  return last?.type === "text" ? [...nodes.slice(0, -1), { type: "text" as const, text: last.text.trimEnd() }].filter((n) => n.type !== "text" || n.text !== "") : nodes;
}

/** `==words==` is highlighted, as the app shows it. */
function marked(text: string): Inline[] {
  if (!text.includes("==")) return [{ type: "text", text }];
  return text
    .split(/==(?=[^\s=])((?:[^=]|=(?!=))*[^\s=])==/g)
    .map((part, i): Inline => (i % 2 ? { type: "color", on: "background", color: "yellow", children: [{ type: "text", text: part }] } : { type: "text", text: part }))
    .filter((node) => node.type !== "text" || node.text !== "");
}
