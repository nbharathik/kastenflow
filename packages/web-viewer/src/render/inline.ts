// The text of a block: marks, links, pictures, formulas and citations, as a
// tree of plain data.

import { siteOf, webAddress, isAbsolute } from "./address";
import { citationsIn, citeLabel } from "./cite";
import { sourceOf, type Md } from "./markdown";
import { pairsOf } from "./pairs";
import { COLORS, leadsTo, type Color, type Inline, type Picture, type Resolver, type Target } from "./tree";
import { wikiParts } from "./wikilink";

/** What the reading of one page carries along. */
export interface Reading {
  src: string;
  ask: Resolver;
  /** Link and picture references by their identifier. */
  definitions: Map<string, Md>;
  /** Footnotes in the order they are first named, with their numbers. */
  footnotes: Map<string, number>;
  /** Whether a formula was met. */
  math: boolean;
}

/** Marks inside marks deeper than this are shown as they are written. */
const DEEPEST = 40;

const COLOR = /^<span\s+style\s*=\s*(["'])\s*(color|background-color)\s*:\s*([a-z]+)\s*;?\s*\1\s*>$/i;
const isColor = (name: string | undefined): name is Color => (COLORS as readonly string[]).includes(name ?? "");

/** The text of a run, as a reader sees it. */
export function plainText(nodes: readonly Inline[]): string {
  let out = "";
  for (const node of nodes) {
    if ("children" in node) out += plainText(node.children);
    else if (node.type === "text" || node.type === "code" || node.type === "raw") out += node.text;
    else if (node.type === "math") out += node.tex;
    else if (node.type === "mention" || node.type === "cite") out += node.label;
    else if (node.type === "break") out += " ";
    else if (node.type === "picture") out += node.alt;
  }
  return out;
}

/** Where the address of a Markdown link goes. */
export function targetOf(href: string, ask: Resolver): Target {
  const web = webAddress(href);
  if (web) return { to: "web", href: web };
  const text = href.trim();
  if (text.startsWith("#")) return { to: "heading", heading: decoded(text.slice(1)) };
  if (/^kasten:/i.test(text) || (text !== "" && !isAbsolute(text))) return ask.link(text);
  return { to: "nowhere", title: text };
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function pictureOf(src: string, ask: Resolver): Picture {
  const web = webAddress(src);
  if (web) return /^https?:/.test(web) ? { from: "web", href: web } : { from: "nowhere" };
  // A `data:` or `blob:` picture, a drive letter: none of them is a file of the vault.
  return isAbsolute(src) || !src.trim() ? { from: "nowhere" } : ask.picture(src);
}

/** The live view a link names after its `#`, which is no heading then: `view:Board` is Board. */
const viewIn = (heading: string): string => /^view:\s*(\S.*)$/i.exec(heading)?.[1] ?? "";

/** What a `[[link]]` goes to and reads. */
export function wikiOf(value: string, ask: Resolver): { target: Target; label: string; heading: string } {
  const { target: name, heading, alias } = wikiParts(value);
  const view = viewIn(heading);
  if (!name) return view ? { target: { to: "view", view }, label: alias || view, heading: "" } : { target: { to: "heading", heading }, label: alias || heading || value, heading };
  const target = ask.wiki(name, heading);
  const shown = "title" in target ? target.title : target.to === "tag" ? `#${target.tag}` : name;
  const label = alias || (heading && target.to !== "tag" ? `${shown} › ${view || heading}` : shown);
  if (view && target.to === "note") return { target: { to: "view", view, page: { path: target.path, title: target.title } }, label, heading: "" };
  return { target, label, heading };
}

const push = (out: Inline[], node: Inline) => {
  const last = out[out.length - 1];
  if (node.type === "text" && last?.type === "text") last.text += node.text;
  else if (node.type !== "text" || node.text) out.push(node);
};

/** `nodes` as inline tree nodes. In a link's text (`linked`) nothing is a link of its own. */
export function inline(nodes: readonly Md[], page: Reading, linked = false, depth = 0): Inline[] {
  const out: Inline[] = [];
  const underlined = pairsOf(nodes, (h) => /^<u\s*>$/i.test(h), (h) => /^<\/u\s*>$/i.test(h));
  const spans = pairsOf(nodes, (h) => /^<span[\s>]/i.test(h), (h) => /^<\/span\s*>$/i.test(h));
  run(0, nodes.length);
  return out;

  function run(from: number, to: number): void {
    for (let i = from; i < to; i++) {
      const node = nodes[i]!;
      if (node.type === "html") {
        const html = (node.value ?? "").trim();
        const color = COLOR.exec(html);
        const end = color && isColor(color[3]?.toLowerCase()) ? spans.get(i) : underlined.get(i);
        if (end !== undefined && end < to && depth < DEEPEST) {
          const children = inline(nodes.slice(i + 1, end), page, linked, depth + 1);
          out.push(color ? { type: "color", on: color[2]!.toLowerCase() === "color" ? "text" : "background", color: color[3]!.toLowerCase() as Color, children } : { type: "u", children });
          i = end;
          continue;
        }
      }
      one(node, nodes[i + 1]);
    }
  }

  function one(node: Md, next: Md | undefined): void {
    const inside = () => inline(node.children ?? [], page, linked, depth + 1);
    if (node.children && depth >= DEEPEST) return push(out, { type: "text", text: sourceOf(node, page.src) });
    switch (node.type) {
      case "text":
        return words(node);
      case "strong":
        return void out.push({ type: "strong", children: inside() });
      case "emphasis":
        return void out.push({ type: "em", children: inside() });
      case "delete":
        return void out.push({ type: "del", children: inside() });
      case "inlineCode":
        return void out.push({ type: "code", text: node.value ?? "" });
      case "break":
        return void out.push({ type: "break" });
      case "inlineMath":
        return maths(node, next);
      case "html":
        return void out.push(/^<br\s*\/?>$/i.test((node.value ?? "").trim()) ? { type: "break" } : { type: "raw", text: node.value ?? "" });
      case "link":
        return link(node, node.url ?? "", node.title);
      case "linkReference": {
        const known = page.definitions.get(node.identifier ?? "");
        return known ? link(node, known.url ?? "", known.title) : push(out, { type: "text", text: sourceOf(node, page.src) });
      }
      case "image":
        return picture(node, node.url ?? "", node.title);
      case "imageReference": {
        const known = page.definitions.get(node.identifier ?? "");
        return known ? picture(node, known.url ?? "", known.title) : push(out, { type: "text", text: sourceOf(node, page.src) });
      }
      case "wikiLink": {
        const { target, label } = wikiOf(node.value ?? "", page.ask);
        return linked ? push(out, { type: "text", text: label }) : void out.push({ type: "mention", target: leadsTo(target), label, ...(node.embed ? { embed: true } : {}) });
      }
      case "footnoteReference": {
        const id = node.identifier ?? "";
        const n = page.footnotes.get(id) ?? page.footnotes.size + 1;
        page.footnotes.set(id, n);
        return linked ? push(out, { type: "text", text: `[${n}]` }) : void out.push({ type: "footnote", id, n });
      }
      default:
        // Nothing the parser gives today; if it ever gives more, the page still reads.
        return push(out, { type: "text", text: sourceOf(node, page.src) });
    }
  }

  function link(node: Md, href: string, title: string | null | undefined): void {
    if (linked) return void inline(node.children ?? [], page, true, depth + 1).forEach((child) => push(out, child));
    const children = inline(node.children ?? [], page, true, depth + 1);
    out.push({ type: "link", target: targetOf(href, page.ask), ...(title ? { title } : {}), children: children.length > 0 ? children : [{ type: "text", text: href }] });
  }

  function picture(node: Md, src: string, title: string | null | undefined): void {
    const found = pictureOf(src, page.ask);
    const alt = node.alt ?? "";
    // Elsewhere a picture of another site is a link to it, which a link cannot hold.
    if (linked && found.from === "web") return push(out, { type: "text", text: alt || title || siteOf(found.href) });
    out.push({ type: "picture", picture: found, alt: alt || (found.from === "nowhere" ? src : ""), ...(title ? { title } : {}) });
  }

  /** Text, with its citations. */
  function words(node: Md): void {
    const text = node.value ?? "";
    const groups = page.ask.cite && !linked ? citationsIn(text) : [];
    // A bracket written `\[` is text, and by now looks like any other.
    if (groups.length === 0 || sourceOf(node, page.src).includes("\\[")) return push(out, { type: "text", text });
    let from = 0;
    for (const group of groups) {
      push(out, { type: "text", text: text.slice(from, group.from) });
      const known = new Map(group.items.map((item) => [item.key, page.ask.cite!(item.key)]));
      out.push({
        type: "cite",
        label: citeLabel(text.slice(group.from, group.to), group.items, (key) => known.get(key) ?? null),
        works: [...known].map(([key, work]) => ({ key, ...(work?.title ? { title: work.title } : {}) })),
      });
      from = group.to;
    }
    push(out, { type: "text", text: text.slice(from) });
  }

  /** A formula by Pandoc's rule: no space just inside single dollars and no digit right after them, so `$5 and $10` stays two prices. */
  function maths(node: Md, next: Md | undefined): void {
    const raw = sourceOf(node, page.src);
    const single = !raw.startsWith("$$");
    const inner = raw.slice(single ? 1 : 2, single ? -1 : -2);
    const after = page.src.charAt(node.position?.end.offset ?? page.src.length) || (next?.value ?? "").charAt(0);
    if (!inner.trim() || (single && (/^\s|\s$/.test(inner) || /^\d/.test(after)))) return push(out, { type: "text", text: raw });
    page.math = true;
    out.push({ type: "math", tex: node.value ?? "" });
  }
}
