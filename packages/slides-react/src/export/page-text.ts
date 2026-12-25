// What a page of a PDF holds beside its picture: the words of the slide where they stand, its links and what its pictures show. They are
// read from the very markup the picture is made from, laid out in a frame nobody sees, so a word lies exactly over its drawing.

import type { Element as DeckElement, Slide } from "@kasten-slides/wasm";

import { safeLink } from "../text/links.ts";

/** A box in slide units, from the slide's top left corner. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One word, or the part of one that stands on a line; a formula is one word, in LaTeX. */
export interface PageWord extends Area {
  text: string;
  /** What parts it from the next word: nothing (one word in two looks), a space, the end of its line, or of its paragraph or cell. */
  then: "" | "space" | "line" | "block";
}

export interface PageLink extends Area {
  /** A web address, or `slide:<id>`. */
  href: string;
}

export interface PageFigure extends Area {
  alt: string;
}

export interface PageText {
  words: PageWord[];
  links: PageLink[];
  figures: PageFigure[];
}

/** The page to read: its markup and styles, as its picture is made of them. */
export interface PageMarkup {
  html: string;
  css: string;
  width: number;
  height: number;
  /** The elements in the order they are read, by id; those not named (the footer, the slide number) come after. */
  order: readonly string[];
  /** Links the markup does not say itself: of groups, by id. */
  links: ReadonlyMap<string, string>;
}

/** The links that elements and groups have as a whole, at any depth. */
export function elementLinks(slide: Slide): Map<string, string> {
  const found = new Map<string, string>();
  const visit = (element: DeckElement): void => {
    const link = safeLink(element.link);
    if (link) found.set(element.id, link);
    if (element.type === "group") element.children.forEach(visit);
  };
  slide.elements.forEach(visit);
  return found;
}

/** The parts of a formula KaTeX has laid out in a row, each as high as what is in it. */
const FORMULA = ":is(.katex-base, .base)";

/** How long fonts and pictures of a page may take to be laid out, in milliseconds. */
const PATIENCE = 5_000;

const union = (boxes: readonly Area[]): Area | null => {
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
};

/** Whether `inner` lies in `outer`, give or take a unit. */
const within = (inner: Area, outer: Area): boolean => inner.x >= outer.x - 1 && inner.y >= outer.y - 1 && inner.x + inner.w <= outer.x + outer.w + 1 && inner.y + inner.h <= outer.y + outer.h + 1;

/** The part of a box that is on the page; null for one that is not on it. */
export function onPage(box: Area, width: number, height: number): Area | null {
  const x = Math.max(0, box.x);
  const y = Math.max(0, box.y);
  const w = Math.min(width, box.x + box.w) - x;
  const h = Math.min(height, box.y + box.h) - y;
  return w > 0.1 && h > 0.1 ? { x, y, w, h } : null;
}

/** Links without those that say again what the box around them says. */
export function apart(links: readonly PageLink[]): PageLink[] {
  return links.filter((link, i) => !links.some((other, k) => k !== i && other.href === link.href && within(link, other) && (k < i || !within(other, link))));
}

const area = (rect: DOMRect): Area => ({ x: rect.left, y: rect.top, w: rect.width, h: rect.height });

/** The rectangles of one word: one for each line it stands on, with the letters on it. */
function partsOf(node: Text, from: number, to: number): { text: string; box: Area }[] {
  const range = node.ownerDocument.createRange();
  const boxOf = (start: number, end: number): Area[] => {
    range.setStart(node, start);
    range.setEnd(node, end);
    return Array.from(range.getClientRects(), area).filter((box) => box.w > 0 && box.h > 0);
  };
  const whole = boxOf(from, to);
  if (whole.length === 0) return [];
  if (whole.length === 1) return [{ text: node.data.slice(from, to), box: whole[0]! }];
  // A word that goes on to the next line, or words written without spaces: letter by letter.
  const parts: { text: string; box: Area }[] = [];
  let at = from;
  for (const letter of node.data.slice(from, to)) {
    const [box] = boxOf(at, at + letter.length);
    at += letter.length;
    const last = parts.at(-1);
    if (!box) {
      if (last) last.text += letter;
    } else if (last && Math.abs(last.box.y - box.y) < Math.min(last.box.h, box.h) / 2) {
      last.text += letter;
      last.box = union([last.box, box])!;
    } else parts.push({ text: letter, box });
  }
  return parts;
}

/** The words under `root`, in the order of the markup. */
function wordsOf(root: Element, view: Window): PageWord[] {
  const words: PageWord[] = [];
  /** What stood between the last word and the next: a space, or the end of a block. */
  let gap: PageWord["then"] = "";
  const end = (then: PageWord["then"]): void => {
    if (then === "block" || gap === "") gap = then;
  };
  const put = (text: string, box: Area): void => {
    const last = words.at(-1);
    // A word that begins below the middle of the one before it, or before it, is on another line.
    if (last) last.then = gap === "block" ? "block" : box.y > last.y + last.h / 2 || box.x < last.x ? "line" : gap;
    words.push({ text, ...box, then: "block" });
    gap = "";
  };
  const visit = (node: Node): void => {
    if (node.nodeType === 3) {
      const text = node as Text;
      const pattern = /\s+|\S+/g;
      for (let found = pattern.exec(text.data); found; found = pattern.exec(text.data)) {
        if (found[0].trim() === "") end("space");
        else for (const part of partsOf(text, found.index, found.index + found[0].length)) put(part.text, part.box);
      }
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    if (element.localName === "style" || element.localName === "script") return;
    const style = view.getComputedStyle(element);
    if (style.display === "none" || Number(style.opacity) === 0) return;
    if (element.classList.contains("katex")) {
      if (style.visibility === "hidden") return;
      const source = element.querySelector("annotation")?.textContent?.trim();
      const bases = Array.from(element.querySelectorAll(FORMULA), (part) => area(part.getBoundingClientRect()));
      const box = union(bases.filter((b) => b.w > 0 && b.h > 0)) ?? area(element.getBoundingClientRect());
      if (source) put(source.replace(/\s+/g, " "), box);
      return;
    }
    // What is hidden may hold something that shows, so only its own words are passed over.
    const block = !style.display.startsWith("inline") && style.display !== "contents";
    if (block) end("block");
    if (element.localName === "br") end("line");
    for (const child of Array.from(element.childNodes)) if (child.nodeType !== 3 || style.visibility !== "hidden") visit(child);
    if (block) end("block");
  };
  visit(root);
  return words;
}

/** The box of an element of the slide; for a group, which is as large as the slide, the box around what it holds. */
function boxOfElement(element: Element): Area | null {
  if (element.getAttribute("data-type") !== "group") return area(element.getBoundingClientRect());
  return union(Array.from(element.querySelectorAll('[data-el]:not([data-type="group"])'), (child) => area(child.getBoundingClientRect())));
}

function linksOf(slide: Element, links: PageMarkup["links"]): PageLink[] {
  const found: PageLink[] = [];
  for (const element of Array.from(slide.querySelectorAll("[data-el]"))) {
    const href = safeLink(element.getAttribute("data-link")) ?? (element.hasAttribute("data-master") ? undefined : links.get(element.getAttribute("data-el") ?? ""));
    const box = href ? boxOfElement(element) : null;
    if (href && box) found.push({ href, ...box });
  }
  // A link in words has a box for every line it stands on.
  for (const link of Array.from(slide.querySelectorAll("[data-href]"))) {
    const href = safeLink(link.getAttribute("data-href"));
    if (href) for (const rect of Array.from(link.getClientRects())) found.push({ href, ...area(rect) });
  }
  return apart(found);
}

function figuresOf(slide: Element): PageFigure[] {
  const named = Array.from(slide.querySelectorAll('img[alt]:not([alt=""]), [role="img"][aria-label], [role="group"][aria-label]'));
  return named.flatMap((element) => {
    const alt = (element.getAttribute("alt") ?? element.getAttribute("aria-label") ?? "").trim();
    const box = element.getAttribute("data-type") === "group" ? boxOfElement(element) : area(element.getBoundingClientRect());
    return alt && box ? [{ alt, ...box }] : [];
  });
}

/** Reads the pages of one file, one after the other, in one frame. */
export class PageReader {
  private frame: HTMLIFrameElement | null = null;

  /** The words, links and pictures of a page; null where the browser lays nothing out. */
  async read({ html, css, width, height, order, links }: PageMarkup): Promise<PageText | null> {
    const page = await this.lay(html, css, width, height);
    const view = page?.defaultView;
    if (!page || !view) return null;
    const slide = page.querySelector(".ks-slide");
    if (!slide) return null;
    const place = (element: Element): number => {
      const at = element.hasAttribute("data-master") ? -1 : order.indexOf(element.getAttribute("data-el") ?? "");
      return at < 0 ? order.length : at;
    };
    const parts = Array.from(slide.children).sort((a, b) => place(a) - place(b));
    const shown = <T extends Area>(items: readonly T[]): T[] =>
      items.flatMap((item) => {
        const box = onPage(item, width, height);
        return box ? [{ ...item, ...box }] : [];
      });
    return { words: shown(parts.flatMap((part) => wordsOf(part, view))), links: shown(linksOf(slide, links)), figures: shown(figuresOf(slide)) };
  }

  /** The box round the formulas of a page, which can be larger than the page; null where nothing is laid out. */
  async formulas(html: string, css: string, width: number, height: number): Promise<Area | null> {
    const page = await this.lay(html, css, width, height);
    return page && union(Array.from(page.querySelectorAll(FORMULA), (part) => area(part.getBoundingClientRect())).filter((box) => box.w > 0 && box.h > 0));
  }

  private async lay(html: string, css: string, width: number, height: number): Promise<Document | null> {
    const page = this.open(width, height);
    if (!page || typeof page.createRange().getClientRects !== "function") return null;
    const style = page.createElement("style");
    style.textContent = `html,body{margin:0;padding:0}\n${css}`;
    page.head.replaceChildren(style);
    page.body.innerHTML = html;
    await settled(page);
    return page;
  }

  close(): void {
    this.frame?.remove();
    this.frame = null;
  }

  private open(width: number, height: number): Document | null {
    if (typeof document === "undefined") return null;
    if (!this.frame) {
      const frame = document.createElement("iframe");
      frame.setAttribute("aria-hidden", "true");
      frame.tabIndex = -1;
      frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${width}px;height:${height}px;border:0;pointer-events:none`;
      document.body.append(frame);
      this.frame = frame;
      // An empty frame is laid out by the rules of very old pages unless its document names its type.
      const page = frame.contentDocument;
      page?.open();
      page?.write("<!doctype html><html><head></head><body></body></html>");
      page?.close();
    }
    return this.frame.contentDocument;
  }
}

/** Waits for the fonts of a page, whose words are else as wide as those of another font; not for ever. */
async function settled(page: Document): Promise<void> {
  if (!page.fonts) return;
  // Asking for a size starts the loading of what the words need.
  page.body.getBoundingClientRect();
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([page.fonts.ready, new Promise<void>((done) => (timer = setTimeout(done, PATIENCE)))]);
  clearTimeout(timer);
}
