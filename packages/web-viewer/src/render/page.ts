// Markdown text in, a page's tree out. Every kind of block the desktop app
// draws becomes a node of its own; whatever else is in the text comes through
// as the text it is, so nothing a person wrote is ever missing from the page.

import { siteOf, webAddress } from "./address";
import { calloutKind, calloutOf } from "./callout";
import { inline, pictureOf, plainText, wikiOf, type Reading } from "./inline";
import { parseMarkdown, sourceOf, type Md } from "./markdown";
import { columnsOf, togglesOf, viewsOf } from "./pairs";
import { leadsTo, type Block, type Footnote, type Inline, type Item, type Page, type Resolver } from "./tree";
import { widgetBlocks } from "./widget";

/** Blocks inside blocks deeper than this are shown as they are written: no page reads that deep, and drawing it would not end well. */
const DEEPEST = 24;
/** A title or summary is Markdown of its own, read apart from the page. */
const LONGEST_TITLE = 20_000;

/** Answers that know no vault: every link that is not a web address goes nowhere. */
export const NOWHERE: Resolver = {
  wiki: (title) => ({ to: "nowhere", title }),
  link: (href) => ({ to: "nowhere", title: href }),
  picture: () => ({ from: "nowhere" }),
};

/** Reads a page's body (Markdown without its frontmatter). It never throws: a text the parser cannot take is shown as text. */
export function readPage(markdown: string, ask: Resolver = NOWHERE): Page {
  const src = markdown.replace(/\r\n?/g, "\n");
  try {
    return build(parseMarkdown(src), src, ask);
  } catch {
    return plainPage(src);
  }
}

/** A page's text just as it is written, for when it cannot be read as Markdown. */
export function plainPage(text: string): Page {
  return { blocks: text.trim() ? [{ type: "raw", text }] : [], footnotes: [], math: false };
}

function build(root: Md, src: string, ask: Resolver): Page {
  const page: Reading = { src, ask, definitions: new Map(), footnotes: new Map(), math: false };
  const notes = new Map<string, Md[]>();
  collect(root, 0);
  /** Definitions apply to the whole page, wherever they are written. */
  function collect(node: Md, depth: number): void {
    for (const child of node.children ?? []) {
      const id = child.identifier ?? "";
      if (child.type === "definition" && !page.definitions.has(id)) page.definitions.set(id, child);
      else if (child.type === "footnoteDefinition") notes.set(id, [...(notes.get(id) ?? []), child]);
      if (depth < DEEPEST) collect(child, depth + 1);
    }
  }
  let headings = 0;
  const blocks = blocksOf(root.children ?? [], 0, true);

  // A footnote may name others, so the list grows while it is written; one that nothing names comes last.
  const footnotes: Footnote[] = [];
  const write = (id: string, n: number) => {
    const children = (notes.get(id) ?? []).flatMap((note) => blocksOf(note.children ?? [], 1, false));
    footnotes.push({ id, n, children });
  };
  for (const [id, n] of page.footnotes) write(id, n);
  for (const id of notes.keys()) {
    if (page.footnotes.has(id)) continue;
    page.footnotes.set(id, page.footnotes.size + 1);
    write(id, page.footnotes.size);
  }
  return { blocks, footnotes, math: page.math };

  /** Sibling blocks. `own` is true where a line is a line of the page: the page itself, a toggle, a callout, a column. */
  function blocksOf(nodes: readonly Md[], depth: number, own: boolean): Block[] {
    if (depth > DEEPEST) return rawOf(nodes);
    const out: Block[] = [];
    const toggles = new Map(togglesOf(nodes).map((t) => [t.start, t]));
    const columns = new Map((depth === 0 ? columnsOf(nodes) : []).map((c) => [c.start, c]));
    const views = new Map((own ? viewsOf(nodes) : []).map((v) => [v.start, v]));
    for (let i = 0; i < nodes.length; i++) {
      const view = views.get(i);
      if (view) {
        // A view of pages reads as the list it is, its name above it.
        if (view.name) out.push({ type: "paragraph", children: [{ type: "strong", children: [{ type: "text", text: view.name }] }] });
        for (const node of nodes.slice(i + 1, view.end)) blockOf(node, depth, own, out);
        i = view.end;
        continue;
      }
      const row = columns.get(i);
      const toggle = toggles.get(i);
      if (row) {
        const cuts = [i, ...row.cuts, row.end];
        const parts = cuts.slice(1).map((cut, k) => blocksOf(nodes.slice(cuts[k]! + 1, cut), depth + 1, true));
        const all = row.widths.reduce((sum, w) => sum + w, 0);
        out.push({ type: "columns", widths: row.widths.length === parts.length && all > 0 ? row.widths.map((w) => (w / all) * 100) : [], columns: parts });
        i = row.end;
      } else if (toggle) {
        out.push({ type: "toggle", open: toggle.open, summary: titleOf(toggle.summary), children: blocksOf(nodes.slice(toggle.body, toggle.end), depth + 1, own) });
        i = toggle.end;
      } else blockOf(nodes[i]!, depth, own, out);
    }
    return out;
  }

  function rawOf(nodes: readonly Md[]): Block[] {
    const from = nodes[0]?.position?.start.offset;
    const to = nodes[nodes.length - 1]?.position?.end.offset;
    return from === undefined || to === undefined ? [] : [{ type: "raw", text: src.slice(from, to) }];
  }

  function blockOf(node: Md, depth: number, own: boolean, out: Block[]): void {
    const kids = node.children ?? [];
    switch (node.type) {
      case "definition":
      case "footnoteDefinition":
        return;
      case "paragraph":
        return void out.push(paragraphOf(kids, own));
      case "heading": {
        const children = inline(kids, page);
        const level = Math.min(6, Math.max(1, node.depth ?? 1)) as 1 | 2 | 3 | 4 | 5 | 6;
        return void out.push({ type: "heading", level, id: `h-${++headings}`, text: plainText(children).trim(), children });
      }
      case "list": {
        const items: Item[] = kids.map((item) => ({
          ...(typeof item.checked === "boolean" ? { checked: item.checked } : {}),
          children: blocksOf(item.children ?? [], depth + 1, false),
        }));
        return void out.push({ type: "list", ordered: Boolean(node.ordered), start: node.start ?? 1, loose: Boolean(node.spread) || kids.some((k) => k.spread), items });
      }
      case "blockquote": {
        const callout = calloutOf(node, src);
        if (!callout) return void out.push({ type: "quote", children: blocksOf(kids, depth + 1, false) });
        return void out.push({
          type: "callout",
          callout: calloutKind(callout.kind),
          title: titleOf(callout.title),
          fold: callout.fold,
          children: blocksOf(callout.children, depth + 1, own),
        });
      }
      case "code":
        return void out.push(...((node.lang === "widget" && widgetBlocks(node.value ?? "")) || [{ type: "code" as const, lang: (node.lang ?? "").trim(), text: node.value ?? "" }]));
      case "math":
        page.math = true;
        return void out.push({ type: "math", tex: node.value ?? "" });
      case "thematicBreak":
        return void out.push({ type: "rule" });
      case "table": {
        const [head = [], ...rows] = kids.map((row) => (row.children ?? []).map((cell) => inline(cell.children ?? [], page)));
        return void out.push({ type: "table", align: node.align ?? [], head, rows });
      }
      case "html":
        // `<br />` on its own line is how the editor keeps an empty line.
        return void out.push(/^(?:<br\s*\/?>\s*)+$/i.test(node.value ?? "") ? { type: "paragraph", children: [] } : { type: "raw", text: node.value ?? "" });
      default:
        return void out.push({ type: "raw", text: sourceOf(node, src) });
    }
  }

  /** A paragraph, or what its only content is when that stands alone on its line. */
  function paragraphOf(kids: readonly Md[], own: boolean): Block {
    const only = kids.length === 1 ? kids[0]! : undefined;
    if (only?.type === "image" || only?.type === "imageReference") {
      const known = only.type === "image" ? only : page.definitions.get(only.identifier ?? "");
      if (known) return figureOf(known.url ?? "", only.alt ?? "", known.title ?? "");
    }
    if (own && only?.type === "wikiLink") {
      const { target, label, heading } = wikiOf(only.value ?? "", ask);
      // `|300` says how wide the picture is, not what it shows.
      if (only.embed && target.to === "file" && target.kind === "picture") return { type: "figure", picture: { from: "vault", path: target.path }, alt: /^\d+(?:x\d+)?$/.test(label) ? "" : label, caption: "", scale: 1 };
      if (only.embed && target.to !== "heading" && !(target.to === "file" && ["pdf", "other"].includes(target.kind))) return { type: "embed", target, heading, label };
      const to = leadsTo(target);
      if (!only.embed && (to.to === "note" || to.to === "choice" || to.to === "nowhere")) return { type: "page", target: to, label };
    }
    if (own && only?.type === "link" && only.children?.length === 1 && only.children[0]!.type === "text") {
      const href = webAddress(only.url ?? "");
      const title = only.children[0]!.value ?? "";
      if (href && title.trim() && title.trim() !== (only.url ?? "").trim() && siteOf(href)) return { type: "bookmark", href, title: title.trim(), site: siteOf(href) };
    }
    return { type: "paragraph", children: inline(kids, page) };
  }

  function figureOf(url: string, alt: string, caption: string): Block {
    // The editor keeps a picture's size where its alt text would be, and an animation's behind its title.
    const behind = /\.animation\.svg$/i.test(url) ? /^(.*)\|(\d+\.\d{2})$/s.exec(alt) : null;
    const only = /^\d+\.\d{2}$/.test(alt);
    const words = behind ? behind[1]! : only ? "" : alt;
    const size = Number(behind ? behind[2] : only ? alt : 0);
    return { type: "figure", picture: pictureOf(url, ask), alt: words, caption, scale: size > 0 ? Math.min(size, 10) : 1 };
  }

  /** A callout's title or a toggle's summary, which are one line of Markdown. */
  function titleOf(markdown: string): Inline[] {
    const text = markdown.replace(/\s+/g, " ").trim();
    if (!text) return [];
    if (text.length > LONGEST_TITLE) return [{ type: "text", text }];
    // A bracket in front keeps a title such as "1. First" or "# One" from being read as a list or a heading.
    const apart: Reading = { ...page, src: `(${text}` };
    const kids = parseMarkdown(apart.src).children ?? [];
    if (kids.length !== 1 || kids[0]!.type !== "paragraph") return [{ type: "text", text }];
    const out = inline(kids[0]!.children ?? [], apart);
    page.math ||= apart.math;
    const first = out[0];
    if (first?.type !== "text" || !first.text.startsWith("(")) return [{ type: "text", text }];
    first.text = first.text.slice(1);
    return first.text ? out : out.slice(1);
  }
}
