// Reads a page the browser has laid out: every word, ground, border, bullet, picture and link becomes a mark with its place.

import type { Paint, PdfDocument, PdfPicture, Tag, TagType } from "@kasten-slides/react/export-kit";

import type { Asset } from "../types";
import { faded, over, paintOf } from "./colour";
import { Flow, type Table } from "./flow";
import type { Fonts } from "./fonts";
import type { Looks } from "./looks";
import { groundOf, numberOf, paintBullet, paintCell, paintGround, paintOpen, paintTick, svgPainter, type Mark } from "./marks";
import type { Pace } from "./pause";
import type { Pictures } from "./pictures";
import type { Underline, Words } from "./text";

const TAGS: Record<string, TagType> = { H1: "H1", H2: "H2", H3: "H3", H4: "H4", H5: "H5", H6: "H6", P: "P", SUMMARY: "P", FIGCAPTION: "Caption", BLOCKQUOTE: "BlockQuote", PRE: "Code", UL: "L", OL: "L", TABLE: "Table", TR: "TR", TH: "TH", TD: "TD", A: "Link", ARTICLE: "Sect" };
/** Tags that hold other tags and no words of their own. */
const HOLDERS = new Set<TagType>(["Document", "Sect", "BlockQuote", "L", "Table", "TR", "Div"]);

/** Where a place a link can go to, or a heading, stands. */
export interface Place {
  flow: Flow<Mark>;
  y: number;
}

export interface Heading extends Place {
  level: number;
  text: string;
}

interface Around {
  flow: Flow<Mark>;
  tag: Tag | null;
  underlines: Underline[];
  alpha: number;
  ground: Paint;
  /** Everything here stays with what follows. */
  keep: boolean;
  block: number;
  table: Table<Mark> | null;
  /** Where the ground of a cell belongs whose words are cut apart from those beside it: to the whole row. */
  frames?: Flow<Mark> | undefined;
}

export class Reader {
  readonly flow = new Flow<Mark>();
  readonly places = new Map<string, Place>();
  readonly headings: Heading[] = [];
  private count = 0;
  private blocks = 0;
  /** Bullets and numbers that wait for the first line of their item. */
  private waiting: { flow: Flow<Mark>; put(baseline: number): Mark; top: number }[] = [];
  private pictures: Promise<unknown>[] = [];
  private view: Window;

  constructor(
    private readonly pdf: PdfDocument,
    private readonly page: Document,
    private readonly fonts: Fonts,
    private readonly looks: Looks,
    private readonly words: Words,
    private readonly files: Pictures,
    private readonly pictureOf: (img: HTMLImageElement) => Asset | null,
    private readonly textHeight: number,
    private readonly pace: Pace,
  ) {
    this.view = page.defaultView!;
  }

  /** Settles when the pictures are in the file. */
  async ready(done: () => void): Promise<void> {
    await Promise.all(this.pictures.map((one) => one.then(done)));
    await this.words.ready();
  }

  async read(root: HTMLElement, ground: Paint): Promise<void> {
    await this.element(root, { flow: this.flow, tag: this.pdf.structure, underlines: [], alpha: 1, ground, keep: false, block: 0, table: null });
    this.flow.settle();
  }

  /** What the words in `el` are to a reader's program. */
  private tagOf(el: Element, up: Tag | null, words: boolean): Tag | null {
    if (!up) return null;
    if (el.tagName === "LI") return up.add("LI");
    const type = TAGS[el.tagName];
    if (type) return up.add(type);
    // Words that stand in no paragraph get one.
    return words && HOLDERS.has(up.type) ? up.add("P") : up;
  }

  private async element(el: HTMLElement, around: Around): Promise<void> {
    await this.pace.step();
    const s = this.view.getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden") return;
    if (el.classList.contains("katex") || el.classList.contains("katex-display")) return this.formula(el, around);
    if (el.tagName === "IMG") return this.picture(el as HTMLImageElement, s, around);
    if (el.tagName === "INPUT") return this.checkbox(el as HTMLInputElement, s, around);
    const ctx: Around = { ...around, alpha: around.alpha * Number(s.opacity) };
    const inline = s.display === "inline";
    const hasWords = Array.from(el.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && (node as Text).data.trim() !== "");
    ctx.tag = this.tagOf(el, around.tag, hasWords);
    if (!inline) ctx.block = ++this.blocks;
    if (/^H[1-6]$/.test(el.tagName) || el.matches("summary,.callout-title,.code-lang,.head-icon,thead") || (el.tagName === "FIGURE" && el.querySelector("figcaption"))) ctx.keep = true;
    if (el.tagName === "FIGCAPTION") ctx.keep = false;
    if (el.id) this.places.set(el.id, { flow: ctx.flow, y: el.getBoundingClientRect().top });
    if (/^H[1-6]$/.test(el.tagName) && !el.classList.contains("title")) this.headings.push({ flow: ctx.flow, y: el.getBoundingClientRect().top, level: Number(el.tagName[1]), text: (el.textContent ?? "").trim() });
    this.decorate(el, s, ctx, inline);
    ctx.frames = undefined;
    if (el.tagName === "A") this.link(el as HTMLAnchorElement, ctx);
    if (el.tagName === "TABLE") ctx.table = { head: null };
    if (el.tagName === "TR" && ctx.table) return this.row(el, ctx);
    const items = s.display === "list-item" ? this.item(el as HTMLLIElement, s, ctx) : null;
    if (el.tagName === "SUMMARY" && el.parentElement?.classList.contains("toggle")) this.openSign(el, s, ctx);

    const kids = Array.from(el.children) as HTMLElement[];
    if (/flex|grid/.test(s.display) && kids.length > 1) {
      const boxes = kids.map((kid) => kid.getBoundingClientRect());
      const tall = boxes.filter((box) => box.height > 40);
      if (tall.length > 1 && tall.every((box, i) => i === 0 || box.left >= tall[i - 1]!.right - 1)) return this.columns(el, kids, ctx);
    }
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) this.text(node as Text, el, ctx);
      else if (node.nodeType === Node.ELEMENT_NODE) {
        if ((node as Element).tagName.toLowerCase() === "svg") this.drawing(node as SVGSVGElement, ctx);
        else await this.element(node as HTMLElement, ctx);
      }
    }
    if (items) this.settleItem(items, el, s);
  }

  /** Grounds, borders and underlines. */
  private decorate(el: HTMLElement, s: CSSStyleDeclaration, ctx: Around, inline: boolean): void {
    const ground = groundOf(s, ctx.alpha);
    if (ground) {
      const n = this.count++;
      if (inline) {
        for (const box of Array.from(el.getClientRects())) {
          if (box.width <= 0) continue;
          const middle = (box.top + box.bottom) / 2;
          // Beside the words it is under, whose line it does not make higher.
          ctx.flow.add(middle - 1, middle + 1, [{ n, tag: null, draw: (page, dy) => paintGround(page, ground, { x: box.left, y: box.top + dy, w: box.width, h: box.height }) }], { keep: ctx.keep });
        }
      } else {
        const box = el.getBoundingClientRect();
        const cell = s.borderCollapse === "collapse" && (el.tagName === "TD" || el.tagName === "TH");
        const pad = Number.parseFloat(s.paddingTop) >= 6 && !cell ? 7 : 0;
        (ctx.frames ?? ctx.flow).frame(box.top, box.bottom, {
          n,
          tag: null,
          frame: (page, slice) => {
            const top = slice.top + slice.dy - (slice.first ? 0 : pad);
            const bottom = slice.bottom + slice.dy + (slice.last ? 0 : pad);
            (cell ? paintCell : paintGround)(page, ground, { x: box.left, y: top, w: box.width, h: bottom - top }, slice.first, slice.last);
          },
        });
      }
      if (ground.ground) ctx.ground = over(ground.ground, ctx.ground);
    }
    if (s.textDecorationLine !== "none" && s.textDecorationLine !== "") {
      const offset = Number.parseFloat(s.textUnderlineOffset);
      const paint = faded(paintOf(s.textDecorationColor), ctx.alpha);
      const lines = s.textDecorationLine.split(" ").filter((line) => line === "underline" || line === "line-through");
      ctx.underlines = [...ctx.underlines, ...lines.map((line) => ({ through: line === "line-through", paint, offset: Number.isNaN(offset) ? null : offset, size: Number.parseFloat(s.fontSize) }))];
    }
    // What stands in a line as a box of its own is not underlined with it.
    if (/inline-|absolute/.test(`${s.display} ${s.position}`)) ctx.underlines = [];
  }

  private link(el: HTMLAnchorElement, ctx: Around): void {
    const href = el.getAttribute("href");
    if (!href) return;
    for (const box of Array.from(el.getClientRects())) {
      const middle = (box.top + box.bottom) / 2;
      ctx.flow.add(middle - 1, middle + 1, [{ n: this.count++, tag: ctx.tag, link: { box: { x: box.left, y: box.top, w: box.width, h: box.height }, href, words: (el.textContent ?? "").trim() } }], { keep: ctx.keep });
    }
  }

  private text(node: Text, el: Element, ctx: Around): void {
    if (node.data === "" || (node.data.trim() === "" && node.data.includes("\n"))) return;
    const look = this.looks.of(el, ctx.alpha);
    const lines = this.words.read(node, look, ctx.underlines);
    if (lines.length > 0) this.markItems(lines[0]!.baseline);
    for (const line of lines) if (look.paint[3] > 0) ctx.flow.add(line.top, line.bottom, [{ n: this.count++, tag: ctx.tag, draw: line.draw }], { keep: ctx.keep, block: ctx.block });
  }

  // Lists

  private item(li: HTMLLIElement, s: CSSStyleDeclaration, ctx: Around): number {
    const tag = ctx.tag;
    const kind = s.listStyleType;
    const at = this.waiting.length;
    const label = kind !== "none" && s.listStylePosition !== "inside" ? (tag?.add("Lbl") ?? null) : null;
    if (tag) ctx.tag = tag.add("LBody");
    if (kind === "none") return at;
    const marker = this.view.getComputedStyle(li, "::marker").color;
    const look = this.looks.of(li, ctx.alpha);
    const paint = marker ? faded(paintOf(marker), ctx.alpha) : look.paint;
    const left = li.getBoundingClientRect().left + Number.parseFloat(s.paddingLeft);
    const n = this.count++;
    const put = (baseline: number): Mark => {
      if (/^(disc|circle|square)$/.test(kind)) return { n, tag: label, draw: (page, dy) => paintBullet(page, kind, left - look.size * 0.85, baseline - look.size * 0.36 + dy, look.size, paint) };
      const text = numberOf(kind, valueOf(li));
      const font = this.fonts.pick(look.chain, "1");
      if (!font) return { n, tag: label, draw: (page, dy) => page.hiddenText([{ text, x: left - 20, y: baseline - look.size + dy, w: 16, h: look.size }]) };
      const wide = font.encode(text).width * look.size;
      return { n, tag: label, draw: (page, dy) => page.text(font, look.size, baseline + dy, paint, [{ text, x: left - wide - look.size * 0.45 }]) };
    };
    this.waiting.push({ flow: ctx.flow, put, top: li.getBoundingClientRect().top });
    return at;
  }

  private markItems(baseline: number): void {
    for (const { flow, put } of this.waiting) flow.add(baseline - 2, baseline, [put(baseline)]);
    this.waiting = [];
  }

  /** An item without words still has its bullet. */
  private settleItem(from: number, li: Element, s: CSSStyleDeclaration): void {
    if (this.waiting.length <= from) return;
    this.markItems(li.getBoundingClientRect().top + Number.parseFloat(s.paddingTop) + Number.parseFloat(s.fontSize) * 1.15);
  }

  private openSign(el: HTMLElement, s: CSSStyleDeclaration, ctx: Around): void {
    const box = el.getBoundingClientRect();
    const paint = faded(paintOf(s.color), ctx.alpha);
    ctx.flow.add(box.top + 8, box.top + 14, [{ n: this.count++, tag: null, draw: (page, dy) => paintOpen(page, box.left - 13, box.top + 12 + dy, paint) }], { keep: true });
  }

  private checkbox(el: HTMLInputElement, s: CSSStyleDeclaration, ctx: Around): void {
    const box = el.getBoundingClientRect();
    if (box.width <= 0) return;
    const ground = groundOf(s, ctx.alpha);
    // The words of the item begin after it, so its bullet's place is what tells of it.
    const tag = ctx.tag?.add("Figure", el.checked ? "Done" : "Not done") ?? null;
    const at = { x: box.left, w: box.width, h: box.height };
    ctx.flow.add(box.top, box.bottom, [
      {
        n: this.count++,
        tag,
        draw: (page, dy) => {
          if (ground) paintGround(page, ground, { ...at, y: box.top + dy });
          if (el.checked) paintTick(page, { ...at, y: box.top + dy }, ctx.ground);
          page.hiddenText([{ text: el.checked ? "\u2611" : "\u2610", ...at, y: box.top + dy }]);
        },
      },
    ]);
  }

  // Things side by side

  private async columns(el: HTMLElement, kids: readonly HTMLElement[], ctx: Around): Promise<void> {
    const parts: Flow<Mark>[] = [];
    for (const kid of kids) {
      const flow = new Flow<Mark>();
      parts.push(flow);
      await this.element(kid, { ...ctx, flow });
    }
    const box = el.getBoundingClientRect();
    ctx.flow.add(box.top, box.bottom, [], { parts, keep: ctx.keep });
  }

  private async row(el: HTMLElement, ctx: Around): Promise<void> {
    const box = el.getBoundingClientRect();
    const head = el.parentElement?.tagName === "THEAD";
    const cells = Array.from(el.children) as HTMLElement[];
    if (!head && box.height > this.textHeight * 0.45) {
      const parts: Flow<Mark>[] = [];
      for (const cell of cells) {
        const flow = new Flow<Mark>();
        parts.push(flow);
        await this.element(cell, { ...ctx, flow, table: null, frames: ctx.flow });
      }
      ctx.flow.add(box.top, box.bottom, [], { parts, table: ctx.table });
      return;
    }
    ctx.flow.add(box.top, box.bottom, [], { table: ctx.table, head, keep: ctx.keep });
    for (const cell of cells) await this.element(cell, { ...ctx, table: null });
  }

  // Pictures and formulas

  private picture(img: HTMLImageElement, s: CSSStyleDeclaration, ctx: Around): void {
    const box = img.getBoundingClientRect();
    const asset = this.pictureOf(img);
    if (box.width <= 0 || box.height <= 0) return;
    let [w, h] = [box.width, box.height];
    // A picture that was held to the sheet's height keeps its shape inside its box.
    const shape = asset?.width && asset.height ? asset.width / asset.height : w / h;
    if (w / h > shape * 1.01) w = h * shape;
    else if (w / h < shape / 1.01) h = w / shape;
    const at = { x: box.left + (box.width - w) / 2, y: box.top + (box.height - h) / 2, w, h };
    let made: PdfPicture | null = null;
    if (asset) {
      const coming = this.queue(() => this.files.embedded(asset, w, h, ctx.ground)).then((picture) => (made = picture));
      // `ready` tells of one that failed; after a cancelled export nobody waits for them any more.
      coming.catch(() => undefined);
      this.pictures.push(coming);
    }
    const tag = ctx.tag?.add("Figure", img.alt || "Picture") ?? null;
    const r = Math.min(Number.parseFloat(s.borderTopLeftRadius) || 0, 12);
    const look = this.looks.of(this.page.querySelector(".set")!, ctx.alpha);
    this.markItems(box.top + Math.min(box.height, look.size));
    ctx.flow.add(
      box.top,
      box.bottom,
      [
        {
          n: this.count++,
          tag,
          draw: (page, dy) => {
            const place = { ...at, y: at.y + dy };
            if (made) page.clipped(place, [r, r, r, r], () => page.picture(made!, place, ctx.alpha));
            else {
              // One this browser could not read still says what it shows.
              page.line(`${place.x} ${place.y} ${w} ${h} re`, [...look.paint.slice(0, 3), 0.2] as unknown as Paint, 1);
              const font = this.fonts.pick(look.chain, " ");
              if (font) page.clipped(place, undefined, () => page.text(font, 12, place.y + Math.min(24, h - 4), look.paint, [{ text: img.alt || "Picture", x: place.x + 10 }]));
            }
          },
        },
      ],
      { keep: ctx.keep, block: ctx.block },
    );
  }

  /** A few pictures at a time: each is held in memory while it is drawn. */
  private lanes: Promise<unknown>[] = [Promise.resolve(), Promise.resolve(), Promise.resolve()];
  private lane = 0;
  private queue<T>(work: () => Promise<T>): Promise<T> {
    const at = this.lane++ % this.lanes.length;
    const next = this.lanes[at]!.then(async () => {
      await this.pace.step();
      return work();
    });
    this.lanes[at] = next.catch(() => null);
    return next;
  }

  private drawing(svg: SVGSVGElement, ctx: Around): void {
    const items = this.svg(svg, ctx);
    const box = svg.getBoundingClientRect();
    if (items.length > 0) ctx.flow.add(box.top, box.bottom, items, { keep: ctx.keep });
  }

  private svg(svg: SVGSVGElement, ctx: Pick<Around, "alpha" | "tag">): Mark[] {
    let cut: Element | null = svg.parentElement;
    while (cut && cut.closest(".katex") && this.view.getComputedStyle(cut).overflowX !== "hidden") cut = cut.parentElement;
    const clip = cut?.closest(".katex") ? cut.getBoundingClientRect() : null;
    const draw = svgPainter(svg, faded(paintOf(this.view.getComputedStyle(svg).color), ctx.alpha), clip && { x: clip.left, y: clip.top, w: clip.width, h: clip.height });
    return draw ? [{ n: this.count++, tag: ctx.tag, draw }] : [];
  }

  /** A formula: KaTeX's own letters and lines, and what it says in TeX for a screen reader. */
  private formula(el: HTMLElement, ctx: Around): void {
    const tex = el.querySelector("annotation")?.textContent?.trim() ?? "";
    const tag = ctx.tag?.add("Formula", tex) ?? null;
    const flat = { alpha: ctx.alpha, tag };
    const html = el.querySelector(".katex-html");
    if (!html) return;
    if (el.classList.contains("katex-display") || el.parentElement?.classList.contains("math") && el.parentElement.tagName === "DIV") {
      const bases = [el, ...html.querySelectorAll(":scope > .katex-base")].map((one) => one.getBoundingClientRect());
      ctx.flow.add(Math.min(...bases.map((b) => b.top)), Math.max(...bases.map((b) => b.bottom)), this.mathMarks(html, flat), { keep: ctx.keep, block: ctx.block });
      return;
    }
    for (const base of Array.from(html.children)) {
      const box = base.getBoundingClientRect();
      const marks = this.mathMarks(base, flat);
      if (marks.length === 0) continue;
      const strut = base.querySelector(".katex-strut");
      if (strut) this.markItems(box.bottom + (Number.parseFloat(this.view.getComputedStyle(strut).verticalAlign) || 0));
      ctx.flow.add(box.top, box.bottom, marks, { keep: ctx.keep, block: ctx.block });
    }
  }

  private mathMarks(el: Element, ctx: Pick<Around, "alpha" | "tag">): Mark[] {
    const s = this.view.getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden") return [];
    if (el.tagName.toLowerCase() === "svg") return this.svg(el as SVGSVGElement, ctx);
    const alpha = ctx.alpha * Number(s.opacity);
    const out: Mark[] = [];
    const ground = groundOf(s, alpha);
    const box = el.getBoundingClientRect();
    if (ground && box.width > 0) {
      // A thin line is measured as a whole pixel on a screen; on paper it is as thin as KaTeX says.
      const size = Number.parseFloat(s.fontSize);
      for (const [i, side] of (["borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth"] as const).entries()) {
        const own = /^([\d.]+)em$/.exec((el as HTMLElement).style[side])?.[1];
        if (own && ground.edges[i]!.width > 0) ground.edges[i] = { ...ground.edges[i]!, width: Number(own) * size };
      }
      out.push({ n: this.count++, tag: null, draw: (page, dy) => paintGround(page, ground, { x: box.left, y: box.top + dy, w: box.width, h: Math.max(box.height, 0.4) }) });
    }
    for (const node of Array.from(el.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) {
        const look = this.looks.of(el, alpha);
        if (look.paint[3] > 0) for (const line of this.words.read(node as Text, look, [])) out.push({ n: this.count++, tag: ctx.tag, draw: line.draw });
      } else if (node.nodeType === Node.ELEMENT_NODE) out.push(...this.mathMarks(node as Element, { alpha, tag: ctx.tag }));
    }
    return out;
  }
}

/** The number of an item in its list. */
function valueOf(li: HTMLLIElement): number {
  let back = 0;
  for (let at: Element | null = li; at; at = at.previousElementSibling) {
    const own = at.getAttribute("value");
    if (own) return Number(own) + back;
    back++;
  }
  return ((li.parentElement as HTMLOListElement | null)?.start ?? 1) + back - 1;
}
