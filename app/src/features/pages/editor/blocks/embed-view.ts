// A page shown inside another: `![[Title]]` on a line of its own, as
// Obsidian's embeds and Notion's synced blocks show one. The page's content
// is drawn read-only with the editor's own schema, so it looks like the page
// it came from; `![[Title#Plan]]` shows only that section. It loads again
// only when the embedded page changes. The Markdown stays `![[Title]]`.

import { parserCtx, schemaCtx } from "@milkdown/kit/core";
import type { Ctx } from "@milkdown/kit/ctx";
import { DOMSerializer, Fragment, type Node as DocNode } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";

import { isDay, linkWords } from "../../../../lib/dates";
import { sectionOf } from "../../markdown/sections";
import { isFileTarget, linksOf, parseWikiTarget, type EmbeddedPage } from "../links";
import { el, withGlyph } from "../ui/dom";
import { freshHost } from "./embed-host";
import "./block-embed.css";
import { embedTool } from "./embed-tools";
import { SmartEmbed } from "./smart-embed";
import { embeddedBox } from "../web-pictures";
import { describe, PICTURES, siteOf, webAddress } from "../web-pictures/address";

/** Blocks drawn at most; a longer page shows its start. */
const MAX_BLOCKS = 60;

/** Whether the part of the page asked for is one block, by its name. */
const isBlock = (heading: string) => heading.startsWith("^");

/** Draws the page's blocks, with a box in the place of a picture that is on the web. */
function drawBlocks(ctx: Ctx, blocks: Fragment, view?: EditorView): HTMLElement | DocumentFragment {
  const schema = ctx.get(schemaCtx);
  const nodes = DOMSerializer.nodesFromSchema(schema);
  for (const name of PICTURES) {
    const own = nodes[name];
    if (own && view) nodes[name] = (node) => embeddedBox(ctx, view, node) ?? own(node);
  }
  return new DOMSerializer(nodes, DOMSerializer.marksFromSchema(schema)).serializeFragment(blocks);
}

/** The embedded page's content as DOM, or a line saying why there is none. */
export function embedContent(ctx: Ctx, page: EmbeddedPage, heading: string, view?: EditorView): Node {
  const markdown = heading ? sectionOf(page.markdown, heading) : page.markdown;
  if (markdown === null && heading.startsWith("^")) return el("p", "kasten-embed-note", { textContent: `This block is no longer in “${page.title}”.` });
  if (markdown === null) return el("p", "kasten-embed-note", { textContent: `“${page.title}” has no section “${heading}”.` });
  if (!markdown.trim()) return el("p", "kasten-embed-note", { textContent: "An empty page." });
  let blocks: Fragment;
  try {
    const doc = ctx.get(parserCtx)(markdown);
    const children: DocNode[] = [];
    doc.content.forEach((child) => void (children.length < MAX_BLOCKS && children.push(child)));
    blocks = Fragment.fromArray(children);
  } catch {
    return el("p", "kasten-embed-note", { textContent: markdown.slice(0, 2000) });
  }
  const dom = drawBlocks(ctx, blocks, view);
  // Pictures are linked relative to the embedded page, not this one.
  for (const img of dom.querySelectorAll("img")) {
    const src = img.getAttribute("src") ?? "";
    // One on the web is never loaded from here: it is said in words.
    if (webAddress(src)) img.replaceWith(el("span", "kasten-web-picture-said", { textContent: `Picture: ${describe(img.alt, img.getAttribute("caption") ?? img.title)} (${siteOf(webAddress(src)!)})` }));
    else img.setAttribute("src", page.url(src));
  }
  // Links inside read as page names, not as `[[brackets]]`.
  for (const link of dom.querySelectorAll<HTMLElement>("[data-wiki-link]")) {
    const target = parseWikiTarget(link.dataset.wikiLink ?? "");
    link.textContent = linkWords(target.title, target.alias);
    link.className = "kasten-embed-link";
  }
  return dom;
}

/** Writes the days an embedded page links again, as another day has begun. */
export function redrawDays(embed: HTMLElement): void {
  for (const link of embed.querySelectorAll<HTMLElement>(".kasten-embed-link")) {
    const target = parseWikiTarget(link.dataset.wikiLink ?? "");
    if (isDay(target.title)) link.textContent = linkWords(target.title, target.alias);
  }
}

/** Draws an embed into `dom`, which the link's node view owns. */
export class EmbedCard {
  /** The link and page version drawn last, so an unchanged page is not
   * fetched again when the page around it saves. */
  private drawn: string | null = null;
  private ticket = 0;
  private smart: SmartEmbed | null = null;
  /** The widgets drawn live in the content, to take away with it. */
  private widgets: (() => void)[] = [];
  private oneBlock = false;

  constructor(
    private readonly dom: HTMLElement,
    private readonly ctx: Ctx,
    /** The page it is shown in, which holds the web pictures shown for now. */
    private readonly view?: EditorView,
  ) {}

  render(value: string): void {
    const target = parseWikiTarget(value);
    const source = linksOf(this.ctx).embed?.(target.title) ?? null;
    const key = `${value}\u0000${source?.stamp ?? "missing"}`;
    if (key === this.drawn) return;
    this.drawn = key;
    this.oneBlock = isBlock(target.heading);
    const ticket = ++this.ticket;
    const label = isBlock(target.heading) ? target.alias || target.title : target.heading ? `${target.alias || target.title} › ${target.heading}` : target.alias || target.title;
    if (!source) {
      this.smart?.unmount();
      // A file is never a page to make: its name says what it is.
      const note = isFileTarget(target.title) ? `No file called “${target.title}”.` : `No page called “${target.title}” yet. Click to create it.`;
      this.draw(label, undefined, el("p", "kasten-embed-note", { textContent: note }));
      return;
    }
    if (!this.dom.querySelector(".kasten-embed-body")) this.draw(label, undefined, el("p", "kasten-embed-note", { textContent: "Loading…" }));
    source.load().then(
      (page) => ticket === this.ticket && this.show(label, page, target.heading),
      () => {
        if (ticket !== this.ticket) return;
        // A live smart view that is replaced by this line stops with it.
        this.smart?.unmount();
        this.draw(label, undefined, el("p", "kasten-embed-note", { textContent: `“${target.title}” could not be read.` }));
      },
    );
  }

  /** Forgets what was drawn, so the next render draws again. */
  reset(): void {
    this.drawn = null;
    this.ticket++;
    this.smart?.unmount();
    this.dropWidgets();
  }

  /** Whether an event belongs to a smart page's live view or a widget in this embed, so the page around it leaves it alone. */
  owns(target: EventTarget | null): boolean {
    if (this.widgets.length > 0 && target instanceof Element && this.dom.contains(target.closest("[data-widget]"))) return true;
    return this.smart?.owns(target) ?? false;
  }

  /** A page's content: a smart page as its live view (its `#view` named), any other as its Markdown. */
  private show(label: string, page: EmbeddedPage, heading: string): void {
    this.smart?.unmount();
    if (page.smart && !isBlock(heading)) {
      const body = el("div", "kasten-smart-embed-body");
      this.draw(label, page.icon, body);
      this.smart ??= new SmartEmbed(this.ctx);
      if (this.smart.mount(body, page, heading)) return;
    }
    const content = embedContent(this.ctx, page, heading, this.view);
    this.draw(label, page.icon, content);
    this.drawWidgets(page);
  }

  /** The content's widgets, live and only to look at, in place of their words. */
  private drawWidgets(page: EmbeddedPage): void {
    const mount = linksOf(this.ctx).mountWidget;
    if (!mount) return;
    for (const still of this.dom.querySelectorAll<HTMLElement>("[data-widget]")) {
      const source = still.dataset.widget ?? "";
      const nothing = () => {};
      const mounted = mount(freshHost(still), { source, editable: false, ...(page.path ? { path: page.path } : {}), body: () => page.markdown, write: nothing, remove: nothing, leave: nothing });
      this.widgets.push(mounted.unmount);
    }
  }

  private dropWidgets(): void {
    for (const unmount of this.widgets.splice(0)) queueMicrotask(unmount);
  }

  private draw(label: string, icon: string | undefined, content: Node): void {
    this.dropWidgets();
    const body = el("div", "kasten-embed-body");
    body.append(content);
    const open = embedTool("kasten-embed-open", "icon:arrow-up-right", "Open page", `Open “${label}”`);
    // One block reads as part of the page: no frame and no title, only the way to where it stands.
    if (this.oneBlock) {
      const corner = el("span", "kasten-embed-head");
      corner.append(open);
      return this.dom.replaceChildren(body, corner);
    }
    const head = el("span", "kasten-embed-head");
    head.append(
      withGlyph(el("span", "kasten-embed-icon"), icon ?? "icon:page", 16),
      el("span", "kasten-embed-title", { textContent: label }),
      // An icon, no words; the whole header opens the page too, so a click on it is the header's.
      open,
    );
    this.dom.replaceChildren(head, body);
  }
}
